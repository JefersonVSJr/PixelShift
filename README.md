# PixelShift - Conversão de Imagem

Conversor de imagens com frontend em React/Vite e backend em Express.

Este projeto foi criado com o objetivo de estudo e portfólio, simulando um site real de conversão de imagens.

---

## Visão Geral

O site trabalha com formatos:

* jpeg
* png
* webp
* heic
* avif

---

## Estrutura

* `frontend/` → aplicacao React/Vite
* `backend/` → API de conversao (Express + Sharp)

---

## Como Rodar o Projeto Localmente

### Prerequisito: 

Node.js

1. Instale dependencias na raiz e nos apps:

   ```
   npm install
   npm install --prefix frontend
   npm install --prefix backend
   ```

2. Suba frontend + backend juntos:

   ```
   npm run dev
   ```

3. Abra:

   ```
   http://localhost:3000
   ```

---

## Comandos uteis

- Apenas frontend:

   ```
   npm run dev:frontend
   ```

- Apenas backend:

   ```
   npm run dev:backend
   ```

---

## Licença

Projeto livre para fins educacionais e de portfólio.
