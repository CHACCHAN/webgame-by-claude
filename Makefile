.PHONY: help check test test-frontend test-backend typecheck build dev-backend dev-reverb dev-frontend

BACKEND_TEST_ENV := APP_ENV=testing \
	APP_KEY=base64:dGVzdGluZ2tleXRlc3RpbmdrZXl0ZXN0aW5na2V5MTI= \
	DB_CONNECTION=sqlite \
	DB_DATABASE=:memory:

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

check: typecheck test build ## Run typecheck, all unit/feature tests, and frontend build

test: test-frontend test-backend ## Run frontend and backend test suites

typecheck: ## Run TypeScript typecheck (frontend)
	cd frontend && npx tsc -b

build: ## Build frontend production bundle
	cd frontend && npm run build

test-frontend: ## Run Vitest unit tests (frontend)
	cd frontend && npx vitest run

test-backend: ## Run PHPUnit feature tests (backend, SQLite in-memory)
	cd backend && $(BACKEND_TEST_ENV) php artisan test

dev-backend: ## Start Laravel API dev server on 127.0.0.1:8000
	cd backend && php artisan serve --host=127.0.0.1 --port=8000

dev-reverb: ## Start Laravel Reverb WebSocket server on 127.0.0.1:8080
	cd backend && php artisan reverb:start --host=127.0.0.1 --port=8080

dev-frontend: ## Start Vite dev server with HMR (:5173)
	cd frontend && npm run dev
