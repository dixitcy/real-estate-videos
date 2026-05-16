// src/lib/prompts/nanoBananaPromptJSON.js

// Toggle: use Replicate's google/nano-banana instead of direct Gemini adapter
// Set to false to use Google GenAI directly (requires GEMINI_API_KEY).
// Set to true to route replace/generate calls via Replicate (requires REPLICATE_API_TOKEN).
export const USE_NANOBANANA_REPLICATE = false;

// Minimal helper to run nano-banana on Replicate and normalize output
// Usage: runNanoBananaReplicate({ baseImageUrl, productImageUrl, promptText, aspectRatio, outputFormat })
export async function runNanoBananaReplicate({
  baseImageUrl,
  productImageUrl,
  promptText = 'replace product in first image with a product in second image',
  aspectRatio = '9:16',
  outputFormat = 'png',
  modelId = 'google/nano-banana',
}) {
  const Replicate = (await import('replicate')).default;
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error('REPLICATE_API_TOKEN is not set');
  const replicate = new Replicate({ auth: token });

  const input = {
    prompt: String(promptText || ''),
    image_input: [String(baseImageUrl || ''), String(productImageUrl || '')],
    aspect_ratio: String(aspectRatio || '9:16'),
    output_format: String(outputFormat || 'png'),
  };

  let raw;
  try {
    raw = await replicate.run(modelId, { input });
  } catch (e) {
    try { console.error('🍌 [nanoBananaReplicate] error', { message: e?.message }); } catch {}
    throw e;
  }

  // Use the documented shape you provided:
  // raw = { ..., output: "https://replicate.delivery/.../file.png", ... }
  let url = null;
  if (raw && typeof raw === 'object' && typeof raw.output === 'string') {
    url = raw.output;
  } else if (typeof raw === 'string') {
    url = raw;
  } else if (raw && typeof raw.url === 'function') {
    const u = raw.url();
    url = typeof u === 'string' ? u : (u?.href || String(u));
  }
  if (!url) throw new Error('Replicate nano-banana returned no URL');
  // Return direct URL; caller handles upload/persistence
  return { output: url, b64: undefined, provider: 'nano-banana' };
}
export const PRODUCT_REPLACE_PROMPT_JSON = {
    mode: "image_to_image",
    input_images: [
      { id: "person_image", description: "A person who will be shown interacting with the product." },
      { id: "product_image", description: "The product to be placed in the scene." }
    ],
    prompt:
      "Create a high quality image where the person from 'person_image' is naturally holding with the object from 'product_image'. The interaction should feel logical, comfortable, and realistic — for example, the person might be holding, using, wearing, or looking at the product. Ensure the lighting, perspective, and proportions of both images are harmonised so they appear in the same scene. Blend seamlessly with no visible artifacts from the source images. Maintain high resolution and an advertising-ready, polished look.",
    composition: {
      style: "photorealistic commercial photography",
      framing: "medium shot, product and person clearly visible",
      orientation: "upright, natural posture",
      background: "neutral or contextually appropriate setting that enhances realism"
    }
  };

// Product shot prompt (AR-style hero product composition)
// todo: ability to replace the aspect ratio
export const PRODUCT_SHOT_PROMPT_JSON = {
  product: "[Enter product name]",
  goal: "Photorealistic AR-style ad where the product bursts out toward the viewer with immersive realism, automatically adapting all visual and motion elements to match the product's unique characteristics",
  orientation: "vertical 9:16",
  viewpoint: "first-person perspective with the product angled for maximum depth and impact",
  action: "product-specific dynamic effects and key visual elements organically emerge and extend beyond the screen, creating a powerful pop-out illusion",
  effects: {
    primary: "Automatically generated 3D effects matching the product's nature — e.g., splashes for liquids, sparks for electronics, fabric motion for apparel",
    secondary: "Subtle atmospheric enhancements (glow, vapor, dust) adapted to the product's style",
    forbidden: [
      "cartoonish rendering",
      "unrealistic proportions",
      "low-quality details"
    ]
  },
  lighting: {
    style: "Automatically matches the product's material, brand palette, and mood — from high-Kelvin crisp tones to warm cinematic glows",
    shadows: "Physically correct, adapting to both the product shape and scene orientation"
  },
  materials_and_detail: "Ultra-detailed, photorealistic surface textures, reflections, and finishes auto-matched to the product's real-world counterpart",
  color_grading: "Dynamic cinematic color palette harmonized with the product’s brand identity and core tones",
  depth_and_perspective: {
    technique: "Exaggerated foreground scale and adaptive depth-of-field optimized per product type",
    aim: "Maximize pop-out realism and immersive depth"
  },
  environment: {
    context: "Adaptive background that supports and enhances the product’s aesthetic — urban, natural, studio, or conceptual",
    integration: "Lighting, reflections, and shadows auto-synced with product and background"
  },
  slogan: {
    text: "[Enter 4-word slogan]",
    word_count: 4,
    placement: "Bold 3D text dynamically integrated into the scene’s motion flow, wrapping around the product or main visual effect",
    integration: "Physically correct shadows, reflections, and perspective, adapting style to match product mood"
  },
  composition: "Agency-grade hero framing, with all visual weight, color, and motion designed automatically for the entered product",
  quality: "Single ultra-realistic high-end output; commercial-grade execution",
  notes: "Every visual, color, and motion element auto-adjusts to align perfectly with the product's category, material, and brand identity"
};

// Product shot prompt (GPT-5 thinking model - Ultra-realistic cinematic hero shot)
export const PRODUCT_SHOT_GPT5_THINKING_PROMPT_JSON = {
  prompt: "Ultra-realistic cinematic hero shot of [CHANGE_PRODUCT_NAME], centered in a dramatic 3D composition with insane depth, high-Kelvin lighting for perfect whites and rich contrast, surrounded by a realistic environment that matches the brand's identity, epic glowing calligraffiti slogan behind the product, neon-lit ambiance wrapping the whole scene, sharp HDR details, flawless motion blur, stunning optical illusions and artistic compositing, ready for interactive animation, 8K resolution, 2:3 aspect ratio, insane realism, perfect focus on fine textures, product appears to pop out of the screen in an explosive 3D illusion, master-grade visual effects"
};
  



// Product shot prompt (Cinematic 3D advertisement, plain text)
export const PRODUCT_SHOT_CINEMATIC_3D_PROMPT_TEXT = `A breathtaking, cinematic 3D advertisement for [PRODUCT]. Frame a dramatic mid-motion scene that captures its explosive energy in a single, frozen moment. The lighting is high-key and bold, with glistening specular highlights and deep, inky shadows that sculpt the product. The scene is saturated with dynamic, chaotic particles—like shattering glass or a burst of cosmic dust—that trails behind the product in a hyper-detailed slow-motion blur. The environment is a surreal, hyperrealistic landscape that mirrors the product's core essence (e.g., a crystalline cavern for a 'crunchy' product, an ethereal neon cityscape for 'energetic'). The brand logo, meticulously constructed from the product’s own elements, appears to be forged from the motion itself. Below it, a bold, minimalist slogan is rendered in a sleek font that harmonizes with the scene's dynamic energy. hyper-detailed, crystal-sharp focus, and vibrantly bold colors for a striking, viral-ready image.`;


/**
 * And then you write these commands in the prompt to get you different shots:
◾️Change to full shot 👉 full shot
◾️Change to extreme full shot 👉 farther and more comprehensive shot

◾️Change to super wide shot 👉 very wide shot

◾️Change to extreme close up shot 👉 strongly zoomed in

◾️Change to high angle 👉 from a high angle

◾️Change to super high angle 👉 from above more clearly

◾️Change to super low angle 👉 from below at a sharp angle

◾️Change to side view 👉 from the side

◾️Change to front view 👉 from the front

◾️Change to back view 👉 from the back

Rhode Pink Lip balm

 * 
 */

// Product shot prompt (Splash effect)
export const PRODUCT_SHOT_SPLASH_PROMPT_JSON = {
  product: "[Enter product name]",
  goal: "Photorealistic high-speed splash shot that freezes liquid motion around the product",
  orientation: "vertical 2:3",
  viewpoint: "front three-quarter, slightly low for power",
  action: "liquid arcs and droplets burst outward, some extending beyond the frame",
  effects: {
    primary: "water or product-matched liquid splash frozen mid-air",
    secondary: "micro droplets, fine mist, faint motion streaks on outer droplets",
    forbidden: ["cartoonish rendering", "unrealistic proportions", "low-quality details"]
  },
  lighting: {
    style: "crisp high-speed strobes, hard speculars for liquid clarity",
    shadows: "sharp, accurate contact with minimal spill"
  },
  materials_and_detail: "Hyper-real droplets, refractive highlights; perfect label legibility",
  color_grading: "Clean, high-key with subtle cool tint for freshness",
  depth_and_perspective: {
    technique: "exaggerated foreground scale; shallow DOF on product logo",
    aim: "maximum pop-out realism"
  },
  environment: {
    context: "studio sweep or glossy acrylic surface",
    integration: "splash reflections and refractions align to light direction"
  },
  slogan: {
    text: "[Four-word slogan here]",
    word_count: 4,
    placement: "bold 3D text tucked behind the splash arc",
    integration: "liquid occlusion and shadow casting over letters"
  },
  composition: "Rule-of-thirds with the splash creating a dynamic S-curve",
  quality: "Single ultra-realistic high-end output; commercial-grade execution",
  notes: "Match splash color/viscosity to product category (e.g., glossy serum vs. water)"
};

// Simple text prompt for product-with-product replacement (Gemini image edit)
export const PRODUCT_REPLACE_SIMPLE_PROMPT_TEXT =
  "replace product in first image with a product in second image";

// Product shot prompt (Warm flat-lay aesthetic)
export const PRODUCT_SHOT_WARM_FLATLAY_PROMPT_JSON = {
  product: "[Enter product name]",
  goal: "Warm, aspirational flat-lay with sun-streaks and soft tactile props",
  orientation: "vertical 2:3",
  viewpoint: "top-down flat-lay, slight parallax for realism",
  action: "sun-beam streaks and soft dust sparklers cross the frame edge",
  effects: {
    primary: "natural window-light beams and soft shadow play",
    secondary: "paper texture and linen fibers visible at macro level",
    forbidden: ["cartoonish rendering", "unrealistic proportions", "low-quality details"]
  },
  lighting: {
    style: "golden-hour window light; gentle bounce fill",
    shadows: "long, soft, and directionally consistent"
  },
  materials_and_detail: "High-fidelity props (linen, ceramic, wood grain); accurate product color",
  color_grading: "Warm golden mids with gentle filmic roll-off",
  depth_and_perspective: {
    technique: "slight perspective shift for depth; micro DOF on product",
    aim: "inviting, editorial realism"
  },
  environment: {
    context: "styled lifestyle board with few premium props",
    integration: "shadow angles and intensity match beam direction"
  },
  slogan: {
    text: "[Four-word slogan here]",
    word_count: 4,
    placement: "subtle 3D emboss on a nearby paper card",
    integration: "correct perspective, soft shadow, slight paper texture"
  },
  composition: "Rule-of-thirds with prop triangles guiding to the product",
  quality: "Single ultra-realistic high-end output; commercial-grade execution",
  notes: "Avoid prop clutter; keep product the undeniable focal point"
};

// Product shot prompt (Natural grounded aesthetic)
export const PRODUCT_SHOT_NATURAL_GROUNDED_PROMPT_JSON = {
  product: "[Enter product name]",
  goal: "Natural, grounded scene with raw materials and daylight realism",
  orientation: "vertical 2:3",
  viewpoint: "slightly above, human eye-level feel",
  action: "fine dust and pollen-like particles add life",
  effects: {
    primary: "subtle daylight flare; natural grain",
    secondary: "tiny airborne particles in sun streaks",
    forbidden: ["plastic-looking wood", "overprocessed clarity", "low-quality details"]
  },
  lighting: {
    style: "window light + negative fill; reflector bounce",
    shadows: "directional, soft penumbra"
  },
  materials_and_detail: "Honest textures: wood grain, stone, paper fiber",
  color_grading: "Warm earthy tones with rich but neutral mids",
  depth_and_perspective: {
    technique: "mild DOF, foreground foliage blur",
    aim: "authentic warmth and freshness"
  },
  environment: {
    context: "wood board, linen napkin, herbs or citrus peel",
    integration: "matching shadow angles and reflectance"
  },
  slogan: {
    text: "[Four-word slogan]",
    word_count: 4,
    placement: "embossed 3D on a paper tag",
    integration: "paper texture + soft shadow"
  },
  composition: "Rule-of-thirds; organic prop triangle to the logo",
  quality: "Single ultra-realistic high-end output; commercial-grade execution",
  notes: "No perfect symmetry; let props feel lived-in",
  vibe: {
    palette: ["sage", "terracotta", "oat", "olive"],
    props: ["linen", "citrus peel", "fresh herbs"],
    texture: "matte ceramic + unfinished wood"
  }
};

// Product shot prompt (Creative 3D ad, plain text)
export const PRODUCT_SHOT_CREATIVE_3D_PROMPT_TEXT = "Creative 3D ad for [Enter product name], with surreal object made from it, matching background color, real slogan below, logo on top, miniature person interacting, minimal and clever concept option with an appropriate name";

// Product shot prompt (Cinematic 3D action-packed ad, plain text)
export const PRODUCT_SHOT_CINEMATIC_3D_ACTION_PROMPT_TEXT =
  "Cinematic 3D action-packed advertisement of [Enter Product Name], captured in a dramatic mid-motion scene that embodies its core energy. Use bold studio lighting with intense highlights and deep shadows, dynamic particles, and slow-motion effects to amplify impact. The environment should feel surreal yet hyperrealistic, designed to reflect the product’s personality (crunchy, energetic, fast, luxurious, refreshing, etc.). Integrate the brand logo crafted from product elements if possible, and place a sleek creative slogan beneath it that matches the mood. Hyper-detailed, sharp, bold, and designed to go viral.";
