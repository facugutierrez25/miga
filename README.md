# Miga

App web para **cumplir el plan de tu nutricionista en el día a día**. Cargás tu plan por porciones,
registrás tus comidas y hábitos y revisás la semana. Miga te ayuda a entender cómo lo que anotaste
se compara con tu plan y a corregir la interpretación cuando hace falta.

Funciona aunque tu nutricionista no use la app.

Sitio: [miga.uy](https://miga.uy)

## Pantallas

- **Hoy:** tira del día con banda y punto «Sigue», panel con «Te toca», registro y diferencias en palabras. Una hoja «Así lo entendí» para revisar y corregir; hábitos con migas y «+».
- **Semana:** tarjeta de sellos o planilla con comidas y hábitos, resumen de comidas como el plan y metas semanales. El detalle abre la fecha en Hoy.
- **Mi plan:** portada con migas, edición por comida en una hoja y configuración de hábitos, alimentos y grupos.
- **Perfil:** datos personales, tema y acceso a exportar.

La [guía de estilo](docs/diseno/guia-de-estilo.md) detalla las reglas D1–D14 del rediseño v3.

## Stack

| Capa | Tecnología |
| --- | --- |
| Backend | Java 21, Spring Boot 4.1, Spring Security, Spring Modulith |
| Base de datos | PostgreSQL 17 + Flyway |
| Frontend | React 19 + TypeScript + Vite |
| Tests | JUnit 5 + Testcontainers, Vitest + Testing Library |
| CI | GitHub Actions |

Arquitectura: monolito modular ([ADR 0001](docs/adr/0001-monolito-modular.md)).

## Estructura

```
backend/    API REST (Spring Boot)
frontend/   App web (React + TypeScript)
docs/adr/   Decisiones de arquitectura
docker-compose.yml   Entorno local
```

## Correrlo en local

Requisitos: **Java 21**, **Maven 3.9+**, **Node 22** y **Docker Desktop** (Windows o Mac).

```bash
# 1. Base de datos
docker compose up -d db

# 2. Backend (en una terminal desde la raíz)  →  http://localhost:8080/api/v1/status
cd backend
mvn spring-boot:run

# 3. Frontend (en otra terminal desde la raíz)  →  http://localhost:5173
cd frontend
npm install
npm run dev
```

Alternativa: `docker compose up -d --build` levanta base + backend juntos.

## Tests

```bash
cd backend && mvn verify        # necesita Docker corriendo (Testcontainers)
cd ../frontend && npm run lint && npm test && npm run build
```

## Variables de entorno (backend)

| Variable | Por defecto | Uso |
| --- | --- | --- |
| `DB_URL` | `jdbc:postgresql://localhost:5432/miga` | Conexión JDBC |
| `DB_USER` / `DB_PASSWORD` | `miga` | Credenciales de la base |
| `DB_POOL_SIZE` | `10` | Tamaño del pool de conexiones |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | Orígenes exactos permitidos para el frontend (sin `*`; en producción `https://miga.uy`) |
| `CORS_ALLOWED_ORIGIN_PATTERNS` | vacío | Patrones https para las vistas previas, por ejemplo `https://miga-*-facugutierrez25.vercel.app` |
| `JWT_SECRET` | secreto de desarrollo | Clave para firmar los tokens (al menos 32 caracteres). Obligatoria en producción y en `docker compose` |
| `APP_TIME_ZONE` | `America/Montevideo` | Zona para el "hoy" de la app y la vigencia del plan |
| `PORT` | `8080` | Puerto HTTP |

En el frontend, `VITE_API_URL` apunta al backend desplegado (en local queda vacío y Vite usa su proxy).

## Estado del producto y próximos pasos

La versión [3.2.0](https://github.com/facugutierrez25/miga/pull/396) incluye registro e inicio de sesión, edición del plan, seguimiento de comidas y hábitos, resumen semanal, exportación y correcciones de la interpretación, incluida la configuración de alimentos flexibles según el plan.

Los próximos cambios se priorizan en el [issues del repositorio](https://github.com/facugutierrez25/miga/issues).
Precios de supermercados e inventario quedan fuera del alcance ([#189](https://github.com/facugutierrez25/miga/issues/189)) y la sección Compras se retiró de la navegación ([#280](https://github.com/facugutierrez25/miga/issues/280)). Las herramientas para nutricionistas quedan para más adelante.
