<?php

namespace App\Http\Controllers;

use Illuminate\Http\Response;

class OpenApiController extends Controller
{
    public function ui(): Response
    {
        $this->ensureEnabled();

        $html = <<<'HTML'
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Content Service · Swagger UI</title>
    <link
      rel="stylesheet"
      href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"
    />
    <style>
      body {
        margin: 0;
        background: #faf8f5;
      }
      .swagger-ui .topbar {
        background-color: #181715;
      }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.addEventListener("load", function () {
        window.ui = SwaggerUIBundle({
          url: "/docs/openapi.json",
          dom_id: "#swagger-ui",
          deepLinking: true,
          persistAuthorization: true,
          displayRequestDuration: true,
          tryItOutEnabled: true,
          presets: [SwaggerUIBundle.presets.apis],
        });
      });
    </script>
  </body>
</html>
HTML;

        return response($html, 200, [
            'Content-Type' => 'text/html; charset=utf-8',
        ]);
    }

    public function spec(): Response
    {
        $this->ensureEnabled();

        $path = base_path('docs/openapi.json');
        if (! is_file($path)) {
            abort(404, 'Especificação OpenAPI não encontrada.');
        }

        $content = file_get_contents($path);
        if ($content === false) {
            abort(500, 'Não foi possível ler a especificação OpenAPI.');
        }

        return response($content, 200, [
            'Content-Type' => 'application/json; charset=utf-8',
        ]);
    }

    private function ensureEnabled(): void
    {
        if (! config('content.docs.enabled')) {
            abort(404, 'Documentação OpenAPI desabilitada neste ambiente.');
        }
    }
}
