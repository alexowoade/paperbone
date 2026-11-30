/**
 * Paperbone Vision Router Worker
 * 
 * Cloudflare Worker for Groq-primary vision cascade with automatic failover.
 * 
 * Tier 1: Groq, qwen/qwen3.8-27b
 * Tier 2: Gemini API, gemini-3.5-flash-lite  
 * Tier 3: OpenRouter free vision
 * Tier 4: Local manual Tap-to-Fix
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    
    // Only handle POST requests to /parse
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }
    
    try {
      const formData = await request.formData();
      const image = formData.get('image');
      const type = formData.get('type') || 'price-list';
      const strips = formData.get('strips') ? JSON.parse(formData.get('strips')) : null;
      
      if (!image) {
        return jsonError(400, 'Missing image field');
      }
      
      // Try Groq first
      let result = await tryGroq(image, type, strips, env);
      if (result.success) {
        return jsonSuccess(result.data);
      }
      
      // Try Gemini fallback
      result = await tryGemini(image, type, strips, env);
      if (result.success) {
        return jsonSuccess(result.data);
      }
      
      // Try OpenRouter
      result = await tryOpenRouter(image, type, strips, env);
      if (result.success) {
        return jsonSuccess(result.data);
      }
      
      // All remote providers failed
      return jsonError(503, 'All vision providers unavailable. Use local Tap-to-Fix.');
      
    } catch (error) {
      console.error('Vision router error:', error);
      return jsonError(500, 'Internal server error');
    }
  }
};

/**
 * Try Groq vision API
 */
async function tryGroq(image, type, strips, env) {
  try {
    // Build request body
    const prompt = buildPrompt(type, strips?.length);
    const formData = new FormData();
    
    if (strips) {
      // Batch multiple strips
      for (let i = 0; i < strips.length; i++) {
        formData.append('image', strips[i]);
      }
    } else {
      formData.append('image', image);
    }
    
    formData.append('prompt', prompt);
    
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': Bearer ,
        'Content-Type': 'multipart/form-data'
      },
      body: formData
    });
    
    if (!response.ok) {
      if (response.status === 404) {
        throw new Error('Groq model retired (404)');
      }
      if (response.status === 429) {
        throw new Error('Groq rate limit exceeded (429)');
      }
      throw new Error(Groq API error: );
    }
    
    const data = await response.json();
    return {
      success: true,
      data: parseGroqResponse(data, strips?.length)
    };
  } catch (error) {
    console.log(Groq failed: );
    return { success: false };
  }
}

/**
 * Try Gemini vision API
 */
async function tryGemini(image, type, strips, env) {
  try {
    const apiKey = env.GEMINI_API_KEY;
    const model = 'gemini-3.5-flash-lite';
    
    const prompt = buildPrompt(type, strips?.length);
    
    // For simplicity, use JSON mode via system instruction
    const requestBody = {
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: 'image/jpeg', data: await imageToBase64(image) } }
        ]
      }]
    };
    
    const response = await fetch(
      https://generativelanguage.googleapis.com/v1beta/models/:generateContent?key=,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody)
      }
    );
    
    if (!response.ok) {
      throw new Error(Gemini API error: );
    }
    
    const data = await response.json();
    return {
      success: true,
      data: parseGeminiResponse(data, strips?.length)
    };
  } catch (error) {
    console.log(Gemini failed: );
    return { success: false };
  }
}

/**
 * Try OpenRouter vision API
 */
async function tryOpenRouter(image, type, strips, env) {
  try {
    const prompt = buildPrompt(type, strips?.length);
    
    const requestBody = {
      model: 'google/gemini-2.0-flash-exp:free',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: await imageToDataUrl(image) } }
          ]
        }
      ]
    };
    
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': Bearer ,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      throw new Error(OpenRouter API error: );
    }
    
    const data = await response.json();
    return {
      success: true,
      data: parseOpenRouterResponse(data, strips?.length)
    };
  } catch (error) {
    console.log(OpenRouter failed: );
    return { success: false };
  }
}

/**
 * Build vision prompt based on type
 */
function buildPrompt(type, stripCount) {
  if (stripCount && stripCount > 1) {
    return You are analyzing a -part . Return JSON with:\n +
      '{\n' +
      '  "type": "' + type + '",\n' +
      '  "parts": [' + Array(stripCount).fill('{ "text": "extracted text", "confidence": 0.0-1.0 }').join(', ') + '\n' +
      '],\n' +
      '  "combinedText": "all parts combined"\n' +
      '}';
  }
  
  return You are analyzing a . Return JSON with:\n +
    '{\n' +
    '  "type": "' + type + '",\n' +
    '  "confidence": 0.0-1.0,\n' +
    '  "text": "extracted text"\n' +
    '}';
}

/**
 * Parse Groq response
 */
function parseGroqResponse(data, stripCount) {
  const content = data.choices[0].message.content;
  try {
    const parsed = JSON.parse(content);
    return {
      type: parsed.type,
      confidence: parsed.confidence || 1,
      text: parsed.text || parsed.combinedText,
      boundingBoxes: [],
      metadata: {
        provider: 'groq',
        model: 'qwen/qwen3.8-27b',
        timestamp: Date.now()
      }
    };
  } catch {
    return null;
  }
}

/**
 * Parse Gemini response
 */
function parseGeminiResponse(data, stripCount) {
  const content = data.candidates[0].content.parts[0].text;
  try {
    const parsed = JSON.parse(content);
    return {
      type: parsed.type,
      confidence: parsed.confidence || 1,
      text: parsed.text || parsed.combinedText,
      boundingBoxes: [],
      metadata: {
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        timestamp: Date.now()
      }
    };
  } catch {
    return null;
  }
}

/**
 * Parse OpenRouter response
 */
function parseOpenRouterResponse(data, stripCount) {
  const content = data.choices[0].message.content;
  try {
    const parsed = JSON.parse(content);
    return {
      type: parsed.type,
      confidence: parsed.confidence || 1,
      text: parsed.text || parsed.combinedText,
      boundingBoxes: [],
      metadata: {
        provider: 'openrouter',
        model: 'google/gemini-2.0-flash-exp:free',
        timestamp: Date.now()
      }
    };
  } catch {
    return null;
  }
}

/**
 * Convert image to base64
 */
async function imageToBase64(image) {
  const arrayBuffer = await image.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert image to data URL
 */
async function imageToDataUrl(image) {
  const base64 = await imageToBase64(image);
  return data:image/jpeg;base64,;
}

/**
 * Return JSON error response
 */
function jsonError(status, message) {
  return new Response(
    JSON.stringify({ error: message }),
    { status, headers: { 'Content-Type': 'application/json' } }
  );
}

/**
 * Return JSON success response
 */
function jsonSuccess(data) {
  return new Response(
    JSON.stringify(data),
    { headers: { 'Content-Type': 'application/json' } }
  );
}
