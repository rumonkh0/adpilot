.PHONY: up down db-up db-migrate db-generate dev build lint typecheck test test-e2e

up: db-up db-migrate
	pnpm run build

db-up:
	docker compose up -d postgres

db-generate:
	pnpm --filter @adpilot/api run prisma:generate

db-migrate:
	pnpm --filter @adpilot/api run prisma:migrate:deploy

down:
	docker compose down

dev:
	pnpm run dev

build:
	pnpm run build

lint:
	pnpm run lint

typecheck:
	pnpm run typecheck

test:
	pnpm run test

test-e2e:
	pnpm run test:e2e
