.PHONY: install build test benchmark run dev prod clean

install:
	python -m pip install -r requirements-lock.txt
	cd frontend && npm ci

build:
	cd frontend && npm run build

run: build
	python -m scripts.one_command_run --serve

run-batch:
	python -m scripts.one_command_run

test:
	python -m pytest
	cd frontend && npm test

benchmark:
	python -m benchmarks.run_benchmarks --sizes 100 1000 10000 --workers 4

benchmark-100k:
	python -m benchmarks.run_benchmarks --sizes 100 1000 10000 100000 --workers 4 --skip-db-100k

dev:
	uvicorn src.main:app --reload --host 127.0.0.1 --port 8000

prod: build
	uvicorn src.main:app --host 0.0.0.0 --port 8000 --workers 1

clean:
	rm -rf data/*.db data/*.db-wal data/*.db-shm
