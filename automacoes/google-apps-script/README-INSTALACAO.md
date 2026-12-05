# Instalação em 5 Minutos — Vigia Drive + Gmail (GestUp v2.0)

Este guia ativa o robô gratuito do Google Apps Script que monitora as pastas de impostos no Google Drive e envia os PDFs aprovados direto pelo Gmail da **fin.up Consultoria**.

---

## Passo 1 — Configurar a Chave Secreta na Vercel (1 min)
1. Acesse o projeto **GestUp** na [Vercel](https://vercel.com) → **Settings** → **Environment Variables**.
2. Adicione a variável:
   - **Key:** `AUTOMACAO_SECRET_KEY`
   - **Value:** crie uma senha forte (ex.: `finup_auto_2026_xK9mP4qR8v`)
   - **Environments:** marque `Production` (e `Preview` se desejar).
3. Clique em **Save** e faça um **Redeploy** da última versão para ativar a variável.

---

## Passo 2 — Criar o Projeto no Google Apps Script (1 min)
1. Acesse [script.google.com](https://script.google.com) logado na conta Google que tem acesso à pasta **`01 - CLIENTES`** no Meu Drive e ao Gmail que enviará as guias.
2. Clique em **Novo projeto** e renomeie o projeto para **`GestUp - Vigia Drive e Guias`**.
3. Apague o código padrão de `Código.gs` e cole **todo o conteúdo** do arquivo [`vigia-finup.gs`](./vigia-finup.gs).
4. No topo do código, ajuste as três linhas abaixo:
   ```javascript
   var GESTUP_BASE_URL = 'https://SEU-DOMINIO-GESTUP.vercel.app';
   var AUTOMACAO_SECRET_KEY = 'MESMA_CHAVE_CONFIGURADA_NA_VERCEL';
   var EMAIL_REMETENTE = 'guias@seudominio.com.br'; // alias configurado no Gmail ("Enviar e-mail como")
   ```
   *(O nome exibido do remetente já está configurado como `'Finup Assessoria'`. Opcional: preencha `EMAIL_COPIA_INTERNA` se quiser receber cópia oculta de todos os envios.)*
5. Clique em **Salvar** (`Ctrl + S`).

---

## Passo 3 — Autorizar Permissões e Testar a Conexão (1 min)
1. Na barra superior do editor do Apps Script, selecione a função **`testarConexao`** no seletor ao lado do botão **Executar**.
2. Clique em **Executar**.
3. Na primeira execução, o Google pedirá autorização:
   - Clique em **Revisar permissões** → escolha sua conta Google;
   - Se aparecer *"O Google não verificou este app"*, clique em **Avançado** → **Acessar GestUp - Vigia Drive e Guias (não seguro)** → **Permitir** *(o script roda exclusivamente na sua própria conta Google)*.
4. Confira o **Registro de execução** na parte inferior:
   - `✅ API GestUp conectada com sucesso!`
   - `✅ Estrutura Google Drive validada: pasta raiz "01 - CLIENTES" encontrada em Meu Drive!`
   - `✅ Permissão Gmail ativa`

---

## Passo 4 — Ativar os 2 Acionadores Automáticos (2 min)
No menu lateral esquerdo do Apps Script, clique no ícone de **Relógio (Acionadores / Triggers)** e adicione **dois acionadores**:

### Acionador 1 — Vigia do Google Drive (a cada 10 minutos)
1. Clique em **+ Adicionar acionador** (canto inferior direito).
2. Configure:
   - **Escolha a função que será executada:** `vigiarNovasGuias`
   - **Selecione a origem do evento:** `Baseado no tempo`
   - **Selecione o tipo de acionador com base no tempo:** `Contador de minutos`
   - **Selecione o intervalo de minutos:** `A cada 10 minutos`
3. Clique em **Salvar**.

### Acionador 2 — Disparador de E-mails Aprovados (a cada 5 minutos)
1. Clique em **+ Adicionar acionador** novamente.
2. Configure:
   - **Escolha a função que será executada:** `dispararEmailsAprovados`
   - **Selecione a origem do evento:** `Baseado no tempo`
   - **Selecione o tipo de acionador com base no tempo:** `Contador de minutos`
   - **Selecione o intervalo de minutos:** `A cada 5 minutos`
3. Clique em **Salvar**.

---

## Padrão Exato de Pastas Monitoradas
O robô captura automaticamente qualquer `.pdf` salvo dentro da estrutura:

```text
01 - CLIENTES / [NOME DO CLIENTE] / IMPOSTO / [SIMPLES NACIONAL ou INSS+FGTS] / [AAAA] / [MMAAAA] / [PREFIXO] [MMAAAA].pdf
```

**Exemplos reais:**
```text
01 - CLIENTES / ADEGA LK / IMPOSTO / SIMPLES NACIONAL / 2026 / 112026 / DAS 112026.pdf
01 - CLIENTES / ADEGA LK / IMPOSTO / INSS+FGTS / 2026 / 112026 / INSS 112026.pdf
01 - CLIENTES / ADEGA LK / IMPOSTO / INSS+FGTS / 2026 / 112026 / FGTS 112026.pdf
```
*(Pastas dentro de `01 - CLIENTES` sem subpasta `IMPOSTO`/`IMPOSTOS` — como `01 - Propostas comerciais`, `04 - ENCERRADOS`, `05 - DASMEI 2025` — são ignoradas automaticamente.)*

### Como funciona no dia a dia
1. A equipe salva o PDF na pasta do cliente no Google Drive.
2. Em até **10 minutos**, o robô detecta o PDF, envia para o GestUp e ele aparece na aba **Central de Envios** (com dupla conferência automática entre o nome do arquivo e a pasta Ano/Mês).
3. Se o nome da pasta do cliente no Drive for abreviado (ex.: `POWERSONG`), basta preencher o campo **"Nome da Pasta no Google Drive"** no cadastro do cliente em **Clientes & Regimes** para o vínculo ser 100% automático.
4. Na **Central de Envios**, marque as guias conferidas e clique em **Aprovar e Disparar E-mails Selecionados**.
5. Em até **5 minutos**, o Apps Script anexa o PDF real do Drive, envia pelo Gmail da fin.up e conclui a tarefa automaticamente no GestUp. Se quiser avisar no WhatsApp, clique no botão verde **WhatsApp (1 Clique)** da linha.
