/**
 * Utilities for project management
 */

function normalizeStatus(value) {
  return String(value || '').trim().toLowerCase();
}

function readStepStatus(step) {
  if (!step) return '';
  if (typeof step === 'string') return normalizeStatus(step);
  return normalizeStatus(step.status);
}

/**
 * Generate a smart project title from brief content
 * @param {string} brief - The project brief
 * @param {object} options - Additional context for title generation
 * @returns {string} Generated title
 */
export function generateProjectTitle(brief, options = {}) {
  if (!brief || typeof brief !== 'string') {
    return 'New Agentic Ad Project';
  }

  const cleanBrief = brief.trim();
  
  // Extract key product/brand words from the brief
  const productKeywords = extractProductKeywords(cleanBrief);
  const actionWords = extractActionWords(cleanBrief);
  
  // If we found a clear product/brand, use it
  if (productKeywords.length > 0) {
    const product = productKeywords[0];
    if (actionWords.length > 0) {
      return `${product} ${actionWords[0]} Ad`;
    }
    return `${product} Ad Campaign`;
  }
  
  // Fallback to first meaningful sentence or phrase
  const sentences = cleanBrief.split(/[.!?]+/).filter(s => s.trim().length > 0);
  if (sentences.length > 0) {
    const firstSentence = sentences[0].trim();
    
    // Clean up and capitalize
    const title = firstSentence
      .replace(/^(create|make|generate|build)\s+/i, '') // Remove command words
      .replace(/\s+/g, ' ') // Normalize spaces
      .trim();
    
    if (title.length > 0) {
      // Capitalize first letter and limit length
      const capitalizedTitle = title.charAt(0).toUpperCase() + title.slice(1);
      return capitalizedTitle.length > 50 
        ? capitalizedTitle.slice(0, 47) + '...' 
        : capitalizedTitle;
    }
  }
  
  // Final fallback
  return cleanBrief.length > 50 
    ? cleanBrief.slice(0, 47) + '...'
    : cleanBrief;
}

/**
 * Extract product/brand keywords from brief
 * @param {string} brief 
 * @returns {string[]} Array of product keywords
 */
function extractProductKeywords(brief) {
  const productPatterns = [
    /\b([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*)\s+(?:product|brand|app|service|tool|device|gadget)/i,
    /(?:for|about|promoting)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*)/i,
    /\b([A-Z][a-zA-Z]*[A-Z][a-zA-Z]*)\b/g, // CamelCase words (brand names)
  ];
  
  const keywords = [];
  
  for (const pattern of productPatterns) {
    const matches = brief.match(pattern);
    if (matches) {
      if (pattern.global) {
        keywords.push(...matches.filter(m => m.length > 2 && m.length < 30));
      } else {
        keywords.push(matches[1]);
      }
    }
  }
  
  return [...new Set(keywords)].slice(0, 3); // Unique, max 3
}

/**
 * Extract action words from brief
 * @param {string} brief 
 * @returns {string[]} Array of action words
 */
function extractActionWords(brief) {
  const actionPatterns = [
    /\b(launch|promotion|campaign|showcase|demo|review|unboxing|tutorial|feature)\b/i,
  ];
  
  const actions = [];
  
  for (const pattern of actionPatterns) {
    const match = brief.match(pattern);
    if (match) {
      actions.push(match[1].toLowerCase());
    }
  }
  
  return actions;
}

/**
 * Format project status for display
 * @param {string} status 
 * @returns {object} Status display info
 */
export function formatProjectStatus(status) {
  const normalizedStatus = normalizeStatus(status);
  const canonicalStatus = ({
    completed: 'compiled',
    processing: 'compiling',
    queued: 'compiling',
    failed: 'error',
  })[normalizedStatus] || normalizedStatus;

  const statusMap = {
    draft: {
      label: 'Draft',
      color: 'bg-gray-100 text-gray-800',
      description: 'Project created, ready for asset generation'
    },
    generating: {
      label: 'Generating',
      color: 'bg-blue-100 text-blue-800',
      description: 'Assets and script being generated'
    },
    ready: {
      label: 'Ready',
      color: 'bg-green-100 text-green-800',
      description: 'Assets generated, ready for final video compilation'
    },
    compiling: {
      label: 'Compiling',
      color: 'bg-yellow-100 text-yellow-800',
      description: 'Final video being compiled'
    },
    compiled: {
      label: 'Completed',
      color: 'bg-purple-100 text-purple-800',
      description: 'Final video ready'
    },
    error: {
      label: 'Error',
      color: 'bg-red-100 text-red-800',
      description: 'Generation failed and needs attention'
    }
  };
  
  return statusMap[canonicalStatus] || statusMap.draft;
}

/**
 * Derive a reliable project status from root + variant summary fields
 * @param {object} project
 * @returns {'draft'|'generating'|'ready'|'compiling'|'compiled'|'error'}
 */
export function deriveProjectDisplayStatus(project = {}) {
  if (!project || typeof project !== 'object') return 'draft';

  const rootStatus = normalizeStatus(project.status);
  const finalStatus = normalizeStatus(
    project.variantFinalStatus ||
    project.finalVideoStatus ||
    project?.variant?.finalVideoStatus ||
    project?.finalVideo?.status
  );

  const stepsSource =
    (project.variantStepStatuses && typeof project.variantStepStatuses === 'object')
      ? project.variantStepStatuses
      : (project.variantSteps && typeof project.variantSteps === 'object')
        ? project.variantSteps
        : (project.steps && typeof project.steps === 'object')
          ? project.steps
          : {};

  const stepStatus = (key) => readStepStatus(stepsSource?.[key]);
  const stepValues = Object.values(stepsSource || {}).map(readStepStatus).filter(Boolean);

  const hasFinalVideo = Boolean(
    project.hasFinalVideo ||
    project.finalVideoUrl ||
    project.variantFinalVideoUrl ||
    project?.variant?.finalVideo?.url
  );

  if (
    hasFinalVideo ||
    ['ready', 'completed', 'compiled', 'success'].includes(finalStatus) ||
    ['compiled', 'completed'].includes(rootStatus)
  ) {
    return 'compiled';
  }

  if (
    ['failed', 'error'].includes(finalStatus) ||
    ['failed', 'error'].includes(rootStatus) ||
    stepValues.includes('error')
  ) {
    return 'error';
  }

  const finalStepStatus = stepStatus('final');
  if (
    ['queued', 'processing', 'compiling', 'starting', 'running'].includes(finalStatus) ||
    ['generating', 'compiling'].includes(finalStepStatus) ||
    rootStatus === 'compiling'
  ) {
    return 'compiling';
  }

  const hasActiveGeneration = ['script', 'voiceover', 'planning', 'images', 'clips', 'music'].some((step) => {
    const status = stepStatus(step);
    return status === 'generating' || status === 'compiling';
  });
  if (hasActiveGeneration || rootStatus === 'generating') {
    return 'generating';
  }

  if (stepStatus('clips') === 'ready' || rootStatus === 'ready') {
    return 'ready';
  }

  const hasPipelineProgress = ['script', 'voiceover', 'planning', 'images', 'clips', 'music']
    .some((step) => stepStatus(step) === 'ready');
  if (hasPipelineProgress) {
    return 'generating';
  }

  return 'draft';
}

function toTitleCase(value) {
  return String(value || '')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

/**
 * Get video kind badge info
 * @param {string} videoKind
 * @returns {{label: string, color: string, key: string}}
 */
export function getVideoKindBadge(videoKind) {
  const normalizedKind = String(videoKind || 'product_only_ad').trim().toLowerCase();
  const kindMap = {
    product_only_ad: {
      label: 'Ad',
      color: 'bg-amber-100 text-amber-800',
    },
    ugc_talking: {
      label: 'UGC Talking',
      color: 'bg-sky-100 text-sky-800',
    },
    story_ad: {
      label: 'Story Ad',
      color: 'bg-indigo-100 text-indigo-800',
    },
    story_grid: {
      label: 'Story Grid',
      color: 'bg-violet-100 text-violet-800',
    },
    greenscreen_overlay: {
      label: 'Greenscreen',
      color: 'bg-teal-100 text-teal-800',
    },
    music_only_product: {
      label: 'Music Product',
      color: 'bg-rose-100 text-rose-800',
    },
    promo_contact_sheet: {
      label: 'Contact Sheet',
      color: 'bg-cyan-100 text-cyan-800',
    },
    product_shoot: {
      label: 'Product Shoot',
      color: 'bg-emerald-100 text-emerald-800',
    },
    promo_slideshow: {
      label: 'Slideshow',
      color: 'bg-fuchsia-100 text-fuchsia-800',
    },
  };

  const fallbackKey = normalizedKind || 'product_only_ad';
  const fallback = {
    label: toTitleCase(fallbackKey) || 'Ad',
    color: 'bg-slate-100 text-slate-800',
  };
  const info = kindMap[fallbackKey] || fallback;
  return { ...info, key: fallbackKey };
}

/**
 * Calculate project completion percentage based on status and assets
 * @param {object} project 
 * @returns {number} Completion percentage (0-100)
 */
export function calculateProjectProgress(project) {
  if (!project) return 0;
  
  const status = project.status;
  const data = project.data || {};
  
  let progress = 0;
  
  // Base progress by status
  switch (status) {
    case 'draft':
      progress = 10;
      break;
    case 'generating':
      progress = 30;
      break;
    case 'ready':
      progress = 70;
      break;
    case 'compiling':
      progress = 90;
      break;
    case 'compiled':
      progress = 100;
      break;
  }
  
  // Bonus progress for having assets
  if (data.projectPlanJson) progress += 10;
  if (data.generatedAssets?.voiceoverUrl) progress += 5;
  if (data.generatedAssets?.productShots?.length > 0) progress += 5;
  if (data.generatedAssets?.brollImages?.length > 0) progress += 5;
  if (data.finalVideoUrl) progress += 5;
  
  return Math.min(100, progress);
}

/**
 * Get project type badge info
 * @param {string} type 
 * @returns {object} Type badge info
 */
export function getProjectTypeBadge(type) {
  const typeMap = {
    agentic: {
      label: 'AI Generated',
      color: 'bg-emerald-100 text-emerald-800',
      icon: '🤖'
    },
    traditional: {
      label: 'Manual Edit',
      color: 'bg-blue-100 text-blue-800',
      icon: '✏️'
    }
  };
  
  return typeMap[type] || typeMap.agentic;
}
