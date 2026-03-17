#!/bin/bash
# ─────────────────────────────────────────────
# arrancar.sh — Script de arranque de Cesta AI
# Uso: bash arrancar.sh
# ─────────────────────────────────────────────

# Colores para el terminal
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo "🧺 Iniciando Cesta AI..."
echo ""

# 1. Cargar variables del archivo .credentials
if [ ! -f ".credentials" ]; then
  echo -e "${RED}ERROR: No encuentro el archivo .credentials${NC}"
  echo "Crea el archivo .credentials con tus claves antes de continuar."
  exit 1
fi

export $(grep -v '^#' .credentials | xargs)
echo -e "${GREEN}✓ Variables cargadas desde .credentials${NC}"

# 2. Verificar que Redis está corriendo
if ! redis-cli ping > /dev/null 2>&1; then
  echo -e "${YELLOW}⚠ Redis no está corriendo. Iniciando...${NC}"
  brew services start redis
  sleep 2
fi
echo -e "${GREEN}✓ Redis corriendo${NC}"

# 3. Build del frontend (React → dist/)
echo -e "${GREEN}✓ Construyendo frontend...${NC}"
npx vite build

# 4. Arrancar el servidor
echo -e "${GREEN}✓ Arrancando servidor en http://localhost:3000${NC}"
echo -e "${GREEN}  Abre: http://localhost:3000/app${NC}"
echo ""
npx tsx watch backend/server.ts
