# SSFTW HRM — Docker Setup Guide (Two-Developer Shared PostgreSQL)

## Architecture
- **Dockerized Services (2):** `backend` (NestJS on port `3000`) and `frontend` (React/Vite on port `5173`).
- **Native Database:** PostgreSQL 19 runs natively on Developer 1's Windows laptop (`hrm_db`, port `5432`). There is **no** PostgreSQL Docker container.

---

## 1. Prerequisites
- Install **Docker Desktop** for Windows (WSL 2 backend).
- Stop any local `npm run start:dev` (`3000`) or `npm run dev` (`5173`) processes before starting Docker Compose.

---

## 2. Initial Setup

### Developer 1 (Database Host)
1. In `D:\SSFTW HRM`, copy `.env.docker.example` to `.env`:
   ```powershell
   Copy-Item .env.docker.example .env
   ```
2. Edit `.env` and set `DATABASE_URL` using `host.docker.internal:5432`:
   ```env
   DATABASE_URL=postgresql://hrm_user:<YOUR_PASSWORD>@host.docker.internal:5432/hrm_db?schema=public
   JWT_ACCESS_SECRET=<YOUR_32_PLUS_CHAR_SECRET>
   ```
3. Build and start:
   ```powershell
   docker compose up --build -d
   ```

### Developer 2 (Connects to Developer 1 over Office LAN)
1. Pull `feature/dev1-auth-rbac` and in `D:\SSFTW HRM`, copy `.env.docker.example` to `.env`:
   ```powershell
   Copy-Item .env.docker.example .env
   ```
2. Edit `.env` and set `DATABASE_URL` using Developer 1's LAN IP (`192.168.1.103:5432`):
   ```env
   DATABASE_URL=postgresql://hrm_user:<SHARED_PASSWORD>@192.168.1.103:5432/hrm_db?schema=public
   JWT_ACCESS_SECRET=<YOUR_32_PLUS_CHAR_SECRET>
   ```
3. Build and start:
   ```powershell
   docker compose up --build -d
   ```

---

## 3. Daily Commands
- **Start:** `docker compose up -d`
- **Stop:** `docker compose down`
- **Rebuild after `git pull`:** `docker compose up --build -d`
- **Restart:** `docker compose restart`
- **View logs:** `docker compose logs -f backend` or `docker compose logs -f frontend`
- **URLs:** Frontend `http://localhost:5173` | Backend `http://localhost:3000` | Swagger `http://localhost:3000/api/docs`

---

## 4. Prisma Migration Ownership
- **Developer 1** owns `hrm-backend/prisma/schema.prisma` and `prisma/migrations/`.
- Future migrations must be coordinated and applied **once** against the shared `hrm_db`:
  ```powershell
  docker compose exec backend npx prisma migrate deploy
  ```
- Never run `prisma migrate reset` or `prisma db push` against `hrm_db`.

---

## 5. Office Verification (When Returning to Office)

### Developer 1
1. Connect to the office LAN and verify your IP (`ipconfig` → `192.168.1.103`).
2. Confirm PostgreSQL 19 service is running on port `5432`.
3. Ensure PostgreSQL accepts LAN + Docker connections:
   - In `postgresql.conf`: `listen_addresses = '*'`
   - In `pg_hba.conf`: allow `host all all 192.168.1.0/24 scram-sha-256` (and Docker subnet if needed)
   - In **Windows Defender Firewall**: allow inbound TCP port `5432` on the Private/Office network.
   - Restart the PostgreSQL 19 Windows service after config changes.
4. Start Docker (`docker compose up -d`) with `host.docker.internal:5432` in `.env`.

### Developer 2
1. Connect to the same office LAN (`192.168.1.102`).
2. Test port `5432` reachability to Developer 1:
   ```powershell
   Test-NetConnection -ComputerName 192.168.1.103 -Port 5432
   ```
3. Start Docker (`docker compose up -d`) with `192.168.1.103:5432` in `.env`.

### Both Developers
- Open `http://localhost:5173`, sign in, and verify Employees, Departments, Designations, and Attendance load from the shared `hrm_db` with no missing records.
