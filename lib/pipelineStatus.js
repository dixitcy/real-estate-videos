/**
 * Pipeline status management utilities
 * Handles step dependencies and auto-invalidation for the video generation pipeline
 */

import { FieldValue } from "firebase-admin/firestore";

// Define the dependency chain for each pipeline step
const STEP_DEPENDENCIES = {
  script: ['voiceover', 'planning', 'images', 'clips', 'final'],
  // Voiceover changes should not force image re-generation; retime shots instead.
  voiceover: ['clips', 'final'],
  planning: ['images', 'clips', 'final'],
  images: ['clips', 'final'],
  clips: ['final'],
  final: []
};

/**
 * Get initial default steps for a new project
 */
export const getInitialSteps = () => {
  const timestamp = FieldValue.serverTimestamp();
  return {
    script: { status: 'pending', version: 0, updatedAt: timestamp },
    voiceover: { status: 'pending', version: 0, updatedAt: timestamp },
    planning: { status: 'pending', version: 0, updatedAt: timestamp },
    images: { status: 'pending', version: 0, updatedAt: timestamp },
    clips: { status: 'pending', version: 0, updatedAt: timestamp },
    final: { status: 'pending', version: 0, updatedAt: timestamp }
  };
};

/**
 * Create Firestore update object to invalidate downstream steps
 * @param {string} stepName - The step that was updated
 * @param {Object} currentSteps - Current steps object (optional)
 * @returns {Object} Firestore update object with downstream steps set to pending
 */
export const invalidateDownstream = (stepName, currentSteps = {}) => {
  const updates = {};
  const dependents = STEP_DEPENDENCIES[stepName] || [];

  dependents.forEach(dep => {
    updates[`steps.${dep}`] = {
      status: 'pending',
      version: 0,
      updatedAt: FieldValue.serverTimestamp()
    };
  });

  return updates;
};

/**
 * Create Firestore update object to update a specific step status
 * @param {string} stepName - The step to update
 * @param {string} status - New status ('generating', 'ready', 'error')
 * @param {number} version - Version number (optional, defaults to 1)
 * @returns {Object} Firestore update object
 */
export const updateStepStatus = (stepName, status, version = 1) => {
  return {
    [`steps.${stepName}`]: {
      status,
      version,
      updatedAt: FieldValue.serverTimestamp()
    }
  };
};

/**
 * Complete a step and invalidate its dependents
 * @param {string} stepName - The step that completed
 * @param {number} version - Version number (optional, defaults to 1)
 * @param {Object} currentSteps - Current steps object (optional)
 * @returns {Object} Combined Firestore update object
 */
export const completeStepAndInvalidate = (stepName, version = 1, currentSteps = {}) => {
  return {
    ...updateStepStatus(stepName, 'ready', version),
    ...invalidateDownstream(stepName, currentSteps)
  };
};

/**
 * Start a step (set to generating)
 * @param {string} stepName - The step to start
 * @param {number} version - Version number (optional, defaults to 1)
 * @returns {Object} Firestore update object
 */
export const startStep = (stepName, version = 1) => {
  return updateStepStatus(stepName, 'generating', version);
};

/**
 * Mark a step as failed
 * @param {string} stepName - The step that failed
 * @param {number} version - Version number (optional, defaults to current version)
 * @returns {Object} Firestore update object
 */
export const failStep = (stepName, version = 1) => {
  return updateStepStatus(stepName, 'error', version);
};

/**
 * Check if a step is ready to be executed based on its dependencies
 * @param {string} stepName - The step to check
 * @param {Object} steps - Current steps object
 * @returns {boolean} True if step can be executed
 */
export const canExecuteStep = (stepName, steps = {}) => {
  // Define what each step depends on to be executed
  const EXECUTION_DEPENDENCIES = {
    script: [],
    voiceover: ['script'],
    planning: ['script'],
    images: ['voiceover', 'planning'],
    clips: ['images'],
    final: ['clips']
  };

  const requiredSteps = EXECUTION_DEPENDENCIES[stepName] || [];
  return requiredSteps.every(dep => steps[dep]?.status === 'ready');
};

/**
 * Get the next step that should be executed in the pipeline
 * @param {Object} steps - Current steps object
 * @returns {string|null} Next step name or null if pipeline is complete
 */
export const getNextStep = (steps = {}) => {
  const stepOrder = ['script', 'voiceover', 'planning', 'images', 'clips', 'final'];

  for (const stepName of stepOrder) {
    const step = steps[stepName];
    if (!step || step.status === 'pending') {
      if (canExecuteStep(stepName, steps)) {
        return stepName;
      }
    }
  }

  return null;
};

/**
 * Build a non-destructive leaf-field patch for a step status update.
 * @param {string} stepName - Pipeline step key (e.g. 'final', 'clips')
 * @param {string} status - Step status ('pending', 'generating', 'ready', 'error', etc.)
 * @param {Object} options
 * @param {string|null} options.errorMessage - Optional error text to set on steps.<step>.error
 * @param {Object} options.extra - Optional extra fields to write under steps.<step>.*
 * @param {boolean} options.incrementVersion - Whether to increment steps.<step>.version
 * @returns {Object} Firestore update patch using dot-notation leaf fields
 */
export const buildStepStatusLeafUpdate = (
  stepName,
  status,
  { errorMessage = null, extra = {}, incrementVersion = true } = {}
) => {
  const now = FieldValue.serverTimestamp();
  const patch = {
    [`steps.${stepName}.status`]: status,
    [`steps.${stepName}.updatedAt`]: now,
    updatedAt: now,
  };

  if (incrementVersion) {
    patch[`steps.${stepName}.version`] = FieldValue.increment(1);
  }

  if (errorMessage) {
    patch[`steps.${stepName}.error`] = String(errorMessage);
  } else {
    patch[`steps.${stepName}.error`] = FieldValue.delete();
  }

  Object.entries(extra || {}).forEach(([key, value]) => {
    patch[`steps.${stepName}.${key}`] = value;
  });

  return patch;
};

/**
 * Apply a non-destructive step status update with create-if-missing fallback.
 * @param {DocumentReference} variantRef - Firestore doc ref for projects/{projectId}/variants/{lang}
 * @param {string} stepName - Pipeline step key
 * @param {string} status - Target step status
 * @param {Object} options - Same options as buildStepStatusLeafUpdate
 */
export const upsertVariantStepStatus = async (
  variantRef,
  stepName,
  status,
  options = {}
) => {
  const { errorMessage = null, extra = {}, incrementVersion = true } = options || {};
  const now = FieldValue.serverTimestamp();
  const patch = buildStepStatusLeafUpdate(stepName, status, { errorMessage, extra, incrementVersion });

  try {
    await variantRef.update(patch);
  } catch {
    const stepFallback = {
      status,
      updatedAt: now,
      ...(incrementVersion ? { version: 1 } : {}),
      ...(errorMessage ? { error: String(errorMessage) } : {}),
      ...(extra || {}),
    };
    await variantRef.set({
      steps: {
        [stepName]: stepFallback,
      },
      updatedAt: now,
    }, { merge: true });
  }
};
