# RiffHub 🎸

> **Onde riffs viram projetos** — Plataforma social para músicos compartilharem composições, riffs e encontrarem colaboradores.

---

## Funcionalidades

- Autenticação com Google (NextAuth v5)
- Feed de riffs com player de áudio
- Upload de áudio (MP3, WAV, M4A) via UploadThing
- Perfil do músico com instrumentos, gêneros e disponibilidade semanal
- Busca de músicos por nome, instrumento e cidade
- Filtros no feed por instrumento e gênero

---

## Stack

| Camada | Tecnologia |
|--------|-----------|
| Framework | Next.js 14 (App Router) |
| Estilização | TailwindCSS |
| Banco de dados | SQLite via Prisma |
| Autenticação | NextAuth v5 (Auth.js) |
| Upload de áudio | UploadThing |
| Deploy | Vercel |

---

## Setup em 5 passos

### 1. Clonar e instalar

```bash
git clone <repo>
cd riffhub
npm install
```

### 2. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

Edite o `.env` com suas chaves:

**DATABASE_URL** — deixe como está (`file:./dev.db`)

**NEXTAUTH_SECRET** — gere com:
```bash
openssl rand -base64 32
```

**AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET**
1. Acesse https://console.cloud.google.com/apis/credentials
2. Crie um projeto → Criar credenciais → ID do cliente OAuth 2.0
3. Tipo: Aplicativo da Web
4. URIs de redirecionamento autorizados: `http://localhost:3000/api/auth/callback/google`

**UPLOADTHING_SECRET / UPLOADTHING_APP_ID**
1. Acesse https://uploadthing.com → Create app
2. Copie as chaves do dashboard

### 3. Configurar banco de dados

```bash
npm run db:push   # Cria as tabelas
npm run db:seed   # Popula com dados de exemplo (5 músicos + 6 riffs)
```

### 4. Rodar em desenvolvimento

```bash
npm run dev
```

Acesse: http://localhost:3000

### 5. Explorar o banco (opcional)

```bash
npm run db:studio
```

---

## Estrutura do projeto

```
riffhub/
├── prisma/
│   ├── schema.prisma       # Modelos do banco de dados
│   └── seed.ts             # Dados de exemplo
├── src/
│   ├── app/
│   │   ├── (app)/          # Rotas autenticadas
│   │   │   ├── feed/       # Feed principal
│   │   │   ├── upload/     # Upload de riff
│   │   │   ├── profile/    # Editar perfil
│   │   │   ├── search/     # Buscar músicos
│   │   │   └── musicians/  # Perfil público
│   │   ├── api/
│   │   │   ├── auth/       # NextAuth
│   │   │   ├── riffs/      # CRUD de riffs
│   │   │   ├── profile/    # Perfil do usuário
│   │   │   └── uploadthing/ # Upload de áudio
│   │   ├── login/          # Página de login
│   │   └── page.tsx        # Landing page
│   ├── components/
│   │   ├── Navbar.tsx
│   │   ├── RiffCard.tsx
│   │   └── AudioPlayer.tsx
│   ├── lib/
│   │   ├── prisma.ts       # Cliente Prisma
│   │   └── uploadthing.ts  # Config UploadThing
│   └── auth.ts             # Config NextAuth
└── .env.example
```

---

## Deploy na Vercel

1. Push para GitHub
2. Importe no Vercel (vercel.com/new)
3. Adicione as variáveis de ambiente no painel
4. Para o banco em produção, troque SQLite por PostgreSQL:
   - Crie um banco grátis em https://neon.tech
   - Mude `provider = "postgresql"` no `schema.prisma`
   - Atualize `DATABASE_URL`

---

## Próximos passos (Day 4+)

- [ ] Comentários por timestamp no áudio
- [ ] Sistema de "seguir" músicos
- [ ] Notificações por email (Resend)
- [ ] Planos pagos (Stripe)

---

Feito para o curso — RiffHub 🎸
