# Robô Local do Pontomais → GestUp v2.0

Automação local em **Node.js + Playwright** para rodar no Windows com duplo clique, exportar o **Relatório de Jornada (.xlsx)** do Pontomais, guardar uma cópia local em `downloads/` e enviar direto para o módulo de **Fechamento de Ponto** do GestUp como `Rascunho`.

---

## Configuração Rápida (3 minutos)

1. Copie `.env.example` para `.env` nesta pasta (`automacoes/robo-pontomais/.env`) e preencha:
   - `PONTOMAIS_EMAIL` e `PONTOMAIS_SENHA`
   - `GESTUP_BASE_URL` (URL do seu GestUp na Vercel)
   - `AUTOMACAO_SECRET_KEY` (mesma chave configurada na Vercel)
   - `GESTUP_EMPRESA_ID` *(opcional — se deixar vazio, o robô lista suas empresas do GestUp para você escolher)*
2. Dê **duplo clique em `rodar-ponto.bat`**.
   - Na primeira execução, o `.bat` instala automaticamente as dependências (`npm install`) e o Chromium do Playwright.
3. No terminal:
   - Pressione **ENTER** para usar o **mês anterior completo** (ou digite outro `MM/AAAA`).
   - Escolha a empresa.
   - Acompanhe o Chromium visível: se o Pontomais exibir **CAPTCHA ou 2FA**, basta resolver na janela aberta e pressionar **ENTER** no terminal para o robô continuar sozinho.
4. Ao finalizar, o backup `.xlsx` fica salvo em `downloads/` e o terminal exibe o resumo completo + o **link direto** para abrir a conferência no GestUp.

### Dica: Enviar uma planilha `.xlsx` já baixada
Se você já tiver um `.xlsx` do Pontomais salvo no computador e quiser apenas enviar direto para o GestUp:
```powershell
npx tsx index.ts --arquivo "C:\caminho\Relatorio_Jornada.xlsx"
```
