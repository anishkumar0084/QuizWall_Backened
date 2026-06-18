/**
 * Swagger/OpenAPI configuration for API documentation.
 * Generates interactive API docs at /api-docs endpoint.
 */

import swaggerJsdoc from 'swagger-jsdoc';
import { config } from './env';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'NebulaQuiz AI API',
      version: '1.0.0',
      description: 'AI-powered quiz application API with real-time battles, friend challenges, and adaptive learning',
      contact: {
        name: 'NebulaQuiz Team',
        email: 'support@nebulaquiz.ai',
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [
      {
        url: `http://localhost:${config.PORT}`,
        description: 'Development server',
      },
      {
        url: 'https://api.nebulaquiz.ai',
        description: 'Production server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT access token obtained from login/register',
        },
        adminSecret: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Admin-Secret',
          description: 'Admin secret key for administrative operations',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            success: {
              type: 'boolean',
              example: false,
            },
            message: {
              type: 'string',
              example: 'Error message',
            },
            code: {
              type: 'string',
              example: 'ERROR_CODE',
            },
          },
        },
        User: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
            },
            name: {
              type: 'string',
              example: 'John Doe',
            },
            email: {
              type: 'string',
              format: 'email',
              example: 'john@example.com',
            },
            avatar: {
              type: 'string',
              nullable: true,
              example: 'https://example.com/avatar.jpg',
            },
            role: {
              type: 'string',
              enum: ['user', 'admin'],
              example: 'user',
            },
            totalScore: {
              type: 'number',
              example: 1500,
            },
            streak: {
              type: 'number',
              example: 7,
            },
            targetExam: {
              type: 'string',
              example: 'neet',
            },
          },
        },
        Question: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
            },
            question: {
              type: 'string',
              example: 'What is the capital of France?',
            },
            options: {
              type: 'array',
              items: {
                type: 'string',
              },
              example: ['London', 'Paris', 'Berlin', 'Madrid'],
            },
            correctIndex: {
              type: 'number',
              example: 1,
            },
            difficulty: {
              type: 'string',
              enum: ['easy', 'medium', 'hard'],
              example: 'medium',
            },
            explanation: {
              type: 'string',
              nullable: true,
              example: 'Paris is the capital and largest city of France.',
            },
          },
        },
      },
      responses: {
        UnauthorizedError: {
          description: 'Access token is missing or invalid',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Error',
              },
            },
          },
        },
        ForbiddenError: {
          description: 'User does not have permission to access this resource',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Error',
              },
            },
          },
        },
        NotFoundError: {
          description: 'The specified resource was not found',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Error',
              },
            },
          },
        },
        ValidationError: {
          description: 'Validation failed',
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/Error',
              },
            },
          },
        },
      },
    },
    tags: [
      {
        name: 'Authentication',
        description: 'User authentication and registration',
      },
      {
        name: 'Quiz',
        description: 'Quiz operations and submissions',
      },
      {
        name: 'Profile',
        description: 'User profile management',
      },
      {
        name: 'Shop',
        description: 'In-app shop and inventory',
      },
      {
        name: 'Leaderboard',
        description: 'Global and study goal leaderboards',
      },
      {
        name: 'Battle',
        description: 'Real-time quiz battles',
      },
      {
        name: 'Friend Challenge',
        description: 'Async friend challenges',
      },
      {
        name: 'Admin',
        description: 'Administrative operations',
      },
    ],
  },
  apis: [
    './src/modules/**/*.routes.ts',
    './src/modules/**/*.controller.ts',
  ],
};

export const swaggerSpec = swaggerJsdoc(options);
