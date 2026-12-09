import React from 'react';
import SwaggerUI from 'swagger-ui-react';
import 'swagger-ui-react/swagger-ui.css';
import { API } from '../config/api';

export default function ApiDocs() {
  return (
    <main className="api-docs-page">
      <header className="api-docs-header">
        <div>
          <a href="/" className="api-docs-back">← Back to DocuVault</a>
          <h1>DocuVault API</h1>
          <p>Interactive API documentation for the gateway and its Auth, Documents, and Storage services.</p>
        </div>
      </header>
      <section className="api-docs-content" aria-label="API reference">
        <SwaggerUI url={`${API}/api-docs-json`} docExpansion="list" displayRequestDuration />
      </section>
    </main>
  );
}
