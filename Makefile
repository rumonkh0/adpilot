.PHONY: up down db-up dev build lint typecheck test test-e2e

up: db-up
	pnpm run build

db-up:
	docker compose up -d postgres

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
