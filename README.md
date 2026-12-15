# LegalConnect — Enterprise Legal Practice & Law Firm Platform

LegalConnect is a full-stack legal practice management, client advisory, and law firm collaboration platform built with **React + TypeScript + Tailwind CSS**, **Express + Node.js 24 (`node:sqlite`)**, **Socket.IO**, **WebRTC**, and an **AI Legal Assistant**.

## Core Capabilities

- **Role-Based Authentication & Onboarding**: `scrypt` password hashing + HMAC-SHA256 JWT tokens supporting **Client / User**, **Independent Advocate**, **Law Firm Managing Partner** (create firm + invite code), **Law Firm Associate** (join via invite code), and **Platform Admin**.
- **Appointment-Gated Connections**: Clients can browse verified advocates and book consultations, and unlock direct messaging, audio/video calling, and file sharing only after booking.
- **Persistent SQLite Database (`node:sqlite`)**: Zero-compile relational persistence (`server/data/legalconnect.db`) with WAL mode, foreign keys, and configurable `DB_PATH`.
- **Real-Time Communication & WebRTC Calling**: Socket.IO rooms for instant messaging, live notifications, and peer-to-peer WebRTC audio/video consultations.
- **Encrypted Document Vault**: Multipart file uploads (`multer`) stored on disk with strict RBAC download authorization.
- **Consumer Grievances & Public Forum**: Consumer Protection Act 2019 jurisdiction classification (District/State/National Commission), 4-stage tracking pipeline (`Registered` → `Under Review` → `Legal Notice` → `Resolved`), advocate proposals, and anonymized public consumer forum.
- **Law Firm Project Management**: 4-column Kanban task board (`To Do`, `In Progress`, `Partner Review`, `Completed`), associate assignment, and **Ethical Walls** (`is_walled`) to isolate sensitive matters.
- **LegalBot AI Research & Drafting Service**: Indian Law research workbench (BNS/BNSS/IPC/CrPC/NI Act 138/TPA) with Firm Shared & Private research threads, statutory deadline auto-detection, Legal Notice Drafter, and live **Gemini**, **OpenAI**, or **Groq** (`GEMINI_API_KEY` / `OPENAI_API_KEY` / `GROQ_API_KEY`) support with a zero-config built-in fallback.

---

## Quick Start (Local)

```bash
# 1. Install all dependencies
npm run install:all

# 2. Configure environment (optional)
cp .env.example .env

# 3. Build frontend & start unified server
npm run build
npm start
```

Open **`http://localhost:5000`**.

### Seeded Accounts (Password: `Legal@2026`)
- **Client:** `vikram@example.com`
- **Firm Managing Partner:** `rajesh.sharma@legalconnect.com` (Firm Code: `APEX-2026`)
- **Firm Senior Associate:** `sneha.kulkarni@apexjuris.com`
- **Independent Advocate:** `priya.deshmukh@legalconnect.com`
- **Admin:** `admin@legalconnect.com`

---

## Deployment

### Docker
```bash
docker build -t legalconnect .
docker run -p 5000:5000 -e JWT_SECRET=your-secret -v legalconnect_data:/app/server/data -v legalconnect_uploads:/app/server/uploads legalconnect
```

### Render (Backend + SQLite + Socket.IO + Persistent Disk)
1. Push this repo to GitHub and create a **Web Service** or **Blueprint** on Render using [`render.yaml`](render.yaml) (Node `24.13.0`, health check `/api/health`, persistent disk mounted at `/var/data`).
2. Render automatically generates `JWT_SECRET` and configures `DB_PATH=/var/data/legalconnect.db` and `UPLOADS_DIR=/var/data/uploads`.
3. Once deployed, copy your Render service URL (e.g., `https://legalconnect-platform.onrender.com`).

### Vercel (Frontend — React + Vite)
1. Import the same GitHub repository in Vercel (Root Directory `.` — uses [`vercel.json`](vercel.json) automatically).
2. Add environment variable in Vercel Project Settings:
   - `VITE_API_URL=https://<your-render-service>.onrender.com`
3. Deploy Vercel, copy your Vercel URL (e.g., `https://legalconnect.vercel.app`), and set `CORS_ORIGIN=https://legalconnect.vercel.app` in your Render Web Service environment variables so REST APIs, file downloads, Socket.IO, and WebRTC signaling connect directly.

---

## Project Structure (For Developers)

```text
├── client/                  # React + TypeScript + Tailwind CSS (Vite)
│   └── src/
│       ├── components/      # Sidebar, TopBar, BookingModal, CallModal (WebRTC)
│       ├── hooks/           # useSocket (Socket.IO live state sync)
│       ├── services/        # api.ts (JWT client + REST wrappers)
│       └── views/           # Role-scoped Workspaces (Auth, Dashboard, Directory,
│                            # Complaints, Cases, Firm, Messages, AI Research, etc.)
├── server/                  # Express + Node.js 24 (node:sqlite) + Socket.IO
│   └── src/
│       ├── config/          # env.js (PORT, CORS_ORIGIN, CLIENT_DIST_PATH)
│       ├── db/              # database.js (SQLite schema, seeds, orphan cleanup)
│       ├── middleware/      # JWT authentication middleware
│       ├── realtime/        # socket.js (User/Firm rooms & WebRTC signaling)
│       ├── routes/          # Modular REST endpoints (auth, lawyers, complaints,
│       │                    # appointments, cases, firms, tasks, messages, docs, ai)
│       ├── services/        # ai.js (Indian Law KB + Gemini/OpenAI/Groq), notifications
│       └── utils/           # auth.js (scrypt/JWT), permissions.js (RBAC & Walls)
├── Dockerfile & render.yaml # Render backend + persistent disk deployment
└── vercel.json              # Vercel Vite frontend deployment & SPA rewrites
```
