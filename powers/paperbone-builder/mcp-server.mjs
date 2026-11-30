/**
 * Paperbone Visual Poster MCP Server
 * 
 * Renders posters/key cards as base64 PNG image blocks for agent inspection.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequest, ListToolsRequest } from '@modelcontextprotocol/sdk/types.js';

/**
 * Create base64 PNG from canvas
 */
function canvasToBase64PNG(canvas) {
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

/**
 * Render Status Flyer
 */
function renderStatusFlyer(qrData, title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 608;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  
  // Background
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, 608, 1080);
  
  // QR code placeholder
  ctx.fillStyle = '#FFFFFF';
  const qrSize = 180;
  const qrX = (608 - qrSize) / 2;
  const qrY = (1080 - qrSize) / 2;
  
  drawPositionMarker(ctx, qrX, qrY, qrSize);
  drawPositionMarker(ctx, qrX + qrSize - 120, qrY, qrSize);
  drawPositionMarker(ctx, qrX, qrY + qrSize - 120, qrSize);
  
  // Data pattern
  for (let row = 2; row < 19; row++) {
    for (let col = 2; col < 19; col++) {
      if ((row < 7 && col < 7) || 
          (row < 7 && col > 13) || 
          (row > 13 && col < 7)) {
        continue;
      }
      if (Math.random() > 0.5) {
        ctx.fillRect(qrX + col * 9, qrY + row * 9, 9, 9);
      }
    }
  }
  
  // Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title || 'Status Flyer', 304, 270);
  
  // Subtitle
  if (subtitle) {
    ctx.font = '24px sans-serif';
    ctx.fillText(subtitle, 304, 378);
  }
  
  return canvasToBase64PNG(canvas);
}

/**
 * Render Staff/Gate Key Card
 */
function renderKeyCard(qrData, title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 350;
  canvas.height = 210;
  const ctx = canvas.getContext('2d');
  
  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 350, 210);
  
  // Border
  ctx.strokeStyle = '#1a1a2e';
  ctx.lineWidth = 5;
  ctx.strokeRect(0, 0, 350, 210);
  
  // QR code
  ctx.fillStyle = '#1a1a2e';
  const qrSize = 120;
  const qrX = 15;
  const qrY = (210 - qrSize) / 2;
  
  drawPositionMarker(ctx, qrX, qrY, qrSize);
  drawPositionMarker(ctx, qrX + qrSize - 80, qrY, qrSize);
  drawPositionMarker(ctx, qrX, qrY + qrSize - 80, qrSize);
  
  // Data pattern
  for (let row = 2; row < 19; row++) {
    for (let col = 2; col < 19; col++) {
      if ((row < 7 && col < 7) || 
          (row < 7 && col > 13) || 
          (row > 13 && col < 7)) {
        continue;
      }
      if (Math.random() > 0.5) {
        ctx.fillRect(qrX + col * 7, qrY + row * 7, 7, 7);
      }
    }
  }
  
  // Title
  ctx.fillStyle = '#1a1a2e';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title || 'Key Card', 150, 30);
  
  // Subtitle
  if (subtitle) {
    ctx.font = '14px sans-serif';
    ctx.fillText(subtitle, 150, 60);
  }
  
  return canvasToBase64PNG(canvas);
}

/**
 * Draw position marker (corner square)
 */
function drawPositionMarker(ctx, x, y, size) {
  const moduleSize = size / 21;
  
  // Outer
  ctx.fillRect(x, y, 7 * moduleSize, 7 * moduleSize);
  
  // Middle
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x + moduleSize, y + moduleSize, 5 * moduleSize, 5 * moduleSize);
  
  // Inner
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(x + 2 * moduleSize, y + 2 * moduleSize, 3 * moduleSize, 3 * moduleSize);
}

/**
 * Main server setup
 */
async function main() {
  const server = new Server(
    {
      name: 'paperbone-builder',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  server.setRequestHandler(ListToolsRequest.method, async () => {
    return {
      tools: [
        {
          name: 'render_status_flyer',
          description: 'Render a WhatsApp Status flyer (9:16) with QR code',
          inputSchema: {
            type: 'object',
            properties: {
              qrData: { type: 'string' },
              title: { type: 'string' },
              subtitle: { type: 'string' }
            },
            required: ['qrData']
          }
        },
        {
          name: 'render_key_card',
          description: 'Render a Staff/Gate Key Card (credit card size)',
          inputSchema: {
            type: 'object',
            properties: {
              qrData: { type: 'string' },
              title: { type: 'string' },
              subtitle: { type: 'string' }
            },
            required: ['qrData']
          }
        }
      ]
    };
  });

  server.setRequestHandler(CallToolRequest.method, async (request) => {
    if (request.params.name === 'render_status_flyer') {
      const { qrData, title, subtitle } = request.params.arguments;
      const base64 = renderStatusFlyer(qrData, title, subtitle);
      
      return {
        content: [
          {
            type: 'image',
            data: base64,
            mimeType: 'image/png'
          }
        ]
      };
    }
    
    if (request.params.name === 'render_key_card') {
      const { qrData, title, subtitle } = request.params.arguments;
      const base64 = renderKeyCard(qrData, title, subtitle);
      
      return {
        content: [
          {
            type: 'image',
            data: base64,
            mimeType: 'image/png'
          }
        ]
      };
    }
    
    throw new Error(`Unknown tool: ${request.params.name}`);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Paperbone Builder MCP Server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error in main():', error);
  process.exit(1);
});
