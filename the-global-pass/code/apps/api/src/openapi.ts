import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { SCOPES } from '@firmli/visa-core';
import { env } from './config/env';

const DESCRIPTION = `
Multi-tenant API for visa and immigration case management.

**Authentication** (three ways, all carry the tenant, so no request names a tenant in its body or path):

1. **User session**: \`POST /v1/auth/login\` (or single sign-on) returns a bearer access token and a rotating refresh token.
2. **API key**: send \`X-API-Key: fvk_...\`. Created by staff under Integrations.
3. **OAuth 2.0 client credentials**: \`POST /v1/oauth/token\` with a client id and secret returns a bearer token.

API keys and OAuth clients are limited by **scopes**. A user is limited by **role** (superadmin, admin, lawyer, client, agent) and by row-level rules:
a client sees only their own cases, a lawyer only the cases of their own country.

**Errors** always have the shape \`{ statusCode, error, message, requestId }\`. Quote \`requestId\` in support requests.

**Rate limits**: 300 requests a minute per address; 10 a minute on login, refresh, registration, single sign-on and token routes. Exceeding them returns 429.
`;

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Firmli Visa API')
    .setDescription(DESCRIPTION)
    .setVersion('1.0')
    .addServer(env().API_URL)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Access token of a signed-in user or of an OAuth 2.0 client' })
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-API-Key', description: 'API key created under Integrations' }, 'api-key')
    .addOAuth2({ type: 'oauth2', flows: { clientCredentials: { tokenUrl: `${env().API_URL}/v1/oauth/token`, scopes: Object.fromEntries(SCOPES.map((s) => [s, s])) } } }, 'oauth2')
    .addBasicAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}
