.PHONY: help up down check test test-frontend test-backend typecheck build dev-backend dev-frontend e2e
.NOTPARALLEL:

# Optional shortcuts on a host with make. The devcontainer uses these Docker commands directly.
COMPOSE := docker compose
CPU := tools/gate/run.sh cpu

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

up: ## Start the database, Bun API, sockets and React with HMR
	$(CPU) $(COMPOSE) up -d --build --wait

down: ## Stop the services and keep the bind-mounted data
	$(COMPOSE) down

check: typecheck test build ## Run both type checks, suites and the production frontend build

test: test-frontend test-backend ## Run Vitest and the Bun API tests

typecheck: up ## Typecheck the application
	$(CPU) $(COMPOSE) exec -T api bun run typecheck
	$(CPU) $(COMPOSE) exec -T web bun run typecheck

build: up ## Build the React bundle
	$(CPU) $(COMPOSE) exec -T web bun run build

test-frontend: up ## Run simulations and client tests on Bun
	$(CPU) $(COMPOSE) exec -T web bun run test --maxWorkers=4

test-backend: up ## Test Hono and Prisma on temporary PostgreSQL databases
	$(CPU) $(COMPOSE) exec -T api bun run test ./tests

dev-backend: ## Start Hono and WebSocket with PostgreSQL
	$(CPU) $(COMPOSE) up -d --build --wait api

dev-frontend: up ## Start the full stack and follow Vite output
	$(COMPOSE) logs -f web

e2e: ## Run the isolated Playwright suite with the software renderer
	$(CPU) $(COMPOSE) run --rm --build e2e
