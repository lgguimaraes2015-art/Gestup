---
name: fechamento-ponto-clt
description: Diretrizes imutáveis, arquitetura determinística em minutos inteiros e regras trabalhistas (CLT / CCT / Pontomais) para o módulo de Fechamento de Ponto do GestUp.
---

# Skill Permanente: Módulo de Fechamento de Ponto (Pontomais / CLT / Horistas)

## 1. Regra de Ouro — Cálculo 100% Determinístico em Minutos Inteiros
- **NUNCA** usar ponto flutuante (`float` / horas decimais) para somar, subtrair ou comparar jornadas de trabalho.
- **TODA** operação temporal deve ser convertida na entrada para **minutos inteiros** (`number` inteiro, `0..1439` para horário no dia; suportando virada de meia-noite com `+1440` quando saída < entrada).
- Conversão para reais (`R$`) ocorre **exclusivamente na última etapa** (resumo financeiro da competência), usando `(minutosInteiros / 60) * valorHora * multiplicador` arredondado em centavos (`Math.round(v * 100) / 100`).
- **NUNCA** utilizar LLM/IA para somar horas, calcular horas extras, adicional noturno, faltas ou gatilhos de Vale-Refeição. Todo o motor vive em funções puras e testáveis em `src/lib/ponto/`.

## 2. Compatibilidade com Relatórios do Pontomais (`.xlsx` / `.csv`)
- O parser (`src/lib/ponto/pontomaisParser.ts`) deve suportar tanto arquivos individuais (1 colaborador) quanto em lote (N colaboradores no mesmo arquivo `.xlsx` ou `.csv`, separados por blocos ou por coluna `Colaborador`/`Funcionário`).
- Identificação tolerante de cabeçalho (normalizando acentos, caixa e espaços):
  - Identificação do colaborador e período no cabeçalho do bloco (ex.: `Colaborador:`, `Funcionário:`, `Nome:`, `Período:`).
  - Colunas de jornada: `Data`, `1ª Entrada`, `1ª Saída`, `2ª Entrada`, `2ª Saída`, `3ª Entrada`, `3ª Saída`, `H. intervalo` / `Intervalo`, `H. faltantes` / `Faltas`, `Horas normais` / `H. normais`, `Horas extras fator 1` / `HE 50%`, `Horas extras fator 2` / `HE 100%`, `Adicional noturno` / `Ad. noturno`.
- Preservar os valores originais calculados pelo Pontomais em cada dia (`pontomais_original`) para exibir o **Comparativo Pontomais × Motor CLT** no painel de auditoria.

## 3. Prevalência da Batida Real para Horistas Flexíveis
- No modo **`horista_flexivel`**:
  - A apuração diária nasce exclusivamente das **batidas reais** (`entrada/saída`), ignorando distorções de grade fixa do Pontomais.
  - **Proteção contra o bug do horário combinado:** se um horista cuja rotina habitual é `10:00–15:55` trabalha em turno combinado `13:16–18:28` (`05:12` bruto), o motor **NÃO** gera falta sobre o período `10:00–13:16` e **NÃO** gera HE 100% indevida sobre `15:55–18:28`; o total diário (`05:12` bruto / `04:57` líquido) é apurado integralmente como **Horas Normais** (com alerta amarelo informativo de *Horário Combinado* para conferência visual).
- No modo **`mensalista_fixa`**:
  - Compara o total líquido trabalhado no dia útil contra a `jornada_diaria_minutos` contratual, aplicando a tolerância do Art. 58, § 1º da CLT antes de apurar falta/atraso ou hora extra.

## 4. Regras Trabalhistas Configuráveis (CLT + CCT)
1. **Tolerância Art. 58, § 1º da CLT** (ativável/desativável por funcionário):
   - Variações de até **5 minutos por batida**, observado o **limite máximo de 10 minutos diários**, não são descontadas nem computadas como hora extra.
   - Se a variação total diária ultrapassar 10 minutos, computa-se a totalidade do excedente/débito (Súmula 366 TST).
2. **Intervalo Intrajornada:**
   - Quando há múltiplas batidas (`1ª Saída` e `2ª Entrada`), utiliza-se o **intervalo efetivamente batido**.
   - Quando há apenas 1 par de batidas (`1ª Entrada` e `1ª Saída`), se `descontar_pausa_sem_batida` estiver ativo e o tempo bruto atingir `jornada_minima_para_pausa_minutos` (ou houver `H. intervalo` informado), aplica-se o desconto da `pausa_padrao_minutos` (ex.: `15 min` para jornadas até 6h).
3. **Regra de Vale-Refeição (VR):**
   - Gatilho configurável em minutos inteiros (ex.: `360` = `06:00`, regra estrita `> gatilho_minutos`).
   - Base configurável por colaborador: **`bruto`** (`Saída - Entrada`) ou **`liquido`** (`Bruto - Pausa`).
   - Flag configurável **`aplicar_tolerancia_clt_vr`**: quando `true`, se o tempo base exceder o gatilho em até 10 min (ex.: `06:03` bruto com gatilho `06:00`), a tolerância absorve o excesso e **não** dispara VR; quando `false`, qualquer minuto acima do gatilho (ex.: `06:03 > 06:00`) dispara 1 VR.
4. **Horas Extras (50% e 100%) e Feriados:**
   - **Feriados** (nacionais pré-carregados + estaduais/municipais cadastrados por empresa): quando `feriado_he_100 = true`, **100% do tempo líquido trabalhado** vai direto para **HE 100%** (sem lançar horas normais nem faltas).
   - **Domingos**: quando `domingo_he_100 = true`, todo tempo líquido trabalhado vai para **HE 100%**.
   - **Dias normais**: o excedente líquido acima da `jornada_diaria_minutos` (respeitada a tolerância CLT quando ativa) vai para **HE Fator 1 (50%)** até `limite_diario_he_1_minutos` (quando definido em CCT), e o que ultrapassar esse limite vai para **HE Fator 2 (100%)**.
5. **Adicional Noturno (Art. 73 da CLT):**
   - Janela padrão `22:00` (`1320`) às `05:00` (`300`), configurável.
   - Suporte à **hora noturna reduzida** (`52m30s` → fator `60 / 52.5 = 8 / 7`) e à **prorrogação após 05:00** (Súmula 60, II, TST) quando a jornada cumprida integralmente no período noturno estende-se após as 05h.

## 5. Escalas CLT, Folgas Semanais, Intrajornada & DSR (Blindagem Jurídica)
- **7 Escalas Nativas (`DPEscalaPonto`):**
  - `horista_flexivel` (< 6h/dia, pausa 15 min, DSR horista + reflexo), `horista_8h` (7h–8h/dia com 1h almoço, DSR horista + reflexo), `5x2_fixa` (grade por dia da semana, 2 folgas fixas ex. Sáb/Dom, HE 50% ou 100% no sábado trabalhado), `5x2_rotativa` (2 folgas móveis/semana), `6x1_fixa` (grade por dia ex. Seg–Sex 08:00 + Sáb 04:00, Dom DSR), `6x1_rotativa` (1 folga móvel/semana), `12x36` (Art. 59-A CLT, teto diário 12h, domingos/feriados compensados por padrão).
- **Intervalo Intrajornada Mínimo (Art. 71, caput, §1º e §4º CLT):**
  - Jornada líquida `> 06:00`: exige intervalo mínimo de `60 min` (ou `30 min` mediante CCT/ACT — Art. 611-A, III CLT).
  - Jornada líquida `> 04:00` até `06:00`: exige intervalo mínimo de `15 min`.
  - Qualquer supressão dispara alerta crítico `INTRAJORNADA_SUPRIMIDA` e calcula o **passivo indenizatório informativo** (`(minutos_suprimidos / 60) * valor_hora * 1.5`), exibido separadamente da folha normal.
- **7º Dia Consecutivo Trabalhado (OJ 410 SDI-1 TST / Art. 67 CLT):**
  - Rastreia sequência real de dias consecutivos trabalhados (respeitando lacunas de calendário). Ao atingir o 7º dia sem folga, dispara alerta crítico `SETIMO_DIA_CONSECUTIVO` e aloca as horas em HE 100% (configurável).
- **Auditoria Semanal de Folgas & Domingos (`semanas_auditoria`):**
  - Agrupa dias por semana calendário (Seg–Dom), conferindo se `dias_trabalhados > 7 - folgas_minimas_semana` (zero falsos positivos em semanas parciais de virada de mês) e contabilizando domingos folgados × trabalhados no mês.
- **DSR Legal (Lei 605/49 Art. 7º + Súmula 172 TST):**
  - Calendário mensal exato (`calcularCalendarioDSRMes`): sábados contam como dias úteis; domingos + feriados em dias não-domingo compõem o numerador.
  - **DSR Horista (`valor_dsr_normais`):** aplicado sobre horas normais de horistas (`valorNormais * (domingosEFeriados / diasUteis)`).
  - **Reflexo DSR (`valor_dsr_reflexo`):** aplicado sobre `(HE 50% + HE 100% + Adicional Noturno) * (domingosEFeriados / diasUteis)` tanto para horistas quanto para mensalistas.

- **Escala Cíclica Contínua (`ciclo_escala` — 4 Semanas A→B→C→D) + Validação do Gestor:**
  - Suporta ciclo contínuo com data-âncora (`data_inicio_semana_a`): `floor(diffDias / 7) % N`, garantindo continuidade exata em meses de 4 ou 5 semanas (a 5ª semana volta para Semana A).
  - Suporta meta diferenciada por dia da semana (ex.: The Black — Dom–Qui `05:30` líq., Sex/Sáb `06:00` líq. `+30 min` com 1h de pausa) tanto em Mensalistas (`5x2_ciclica`) quanto em Horistas (`horista_flexivel`).
  - **Fluxo de Validação do Gestor (Luiz Gustavo / Igor):**
    - *Trabalhou na folga prevista:* permite confirmar HE da folga OU informar **"Trocada para qual data"** (`folga_trocada_para_data`), convertendo o dia origem para jornada normal e compensando automaticamente o dia destino (sem falta e preservando DSR).
    - *Falta em dia previsto como TRABALHA:* sinaliza risco de perda de DSR (Art. 6º Lei 605/49) e permite validar como Falta Injustificada (sem desconto duplo em horista), Atestado/Justificada ou Folga Trocada.
  - Emite **Relatório de Auditoria de Escala & Ponto (PDF)** dedicado via `exportarRelatorioAuditoriaEscalaPDF`.
  - *Nota:* A trava de domingo quinzenal (Art. 386 CLT) não deve ser ativada até alinhamento futuro.

## 6. Trava de Segurança & Auditoria Obrigatória
- **Erros Críticos (🔴):**
  - Batida ímpar (entrada sem saída ou vice-versa).
  - Interjornada menor que **11 horas** (`660 min`) entre a última saída do dia anterior e a primeira entrada do dia seguinte (Art. 66 CLT).
  - Jornada diária líquida acima de **10 horas** (`600 min`, Art. 59 CLT) — ou **12 horas** (`720 min`, Art. 59-A CLT) na escala `12x36`.
  - Supressão de intervalo intrajornada obrigatório (Art. 71 §4º CLT).
  - 7º dia consecutivo trabalhado sem folga (OJ 410 SDI-1 TST).
- **Pontos de Atenção (🟡):**
  - Caso limite de VR (tempo base dentro de ±10 min do gatilho de VR, ex.: `05:55` a `06:10`).
  - Horário combinado (desvio relevante em relação ao horário habitual cadastrado).
  - Feriado trabalhado / Trabalho em folga fixa da escala.
  - Falta autônoma em dia útil da grade fixa (com alerta de impacto no DSR — Art. 6º Lei 605/49) e folgas semanais insuficientes.
  - Divergência relevante entre o cálculo do Pontomais e o Motor CLT.
- **Ajuste Manual Auditável:**
  - Qualquer edição de batida, marcação de "Horário Combinado / Sem Falta" ou override manual de VR exige registro de **justificativa**, **autor** e **timestamp**, preservando sempre os dados originais do Pontomais.

## 7. Regra de Preservação de Dados & Testes
- Nunca alterar ou limpar dados já salvos em `gestup_state` (PostgreSQL Neon).
- Todo ajuste no motor `src/lib/ponto/cltEngine.ts` deve passar integralmente pela suíte `npm run test` (`src/lib/ponto/__tests__/cltEngine.test.ts`), incluindo os 4 cenários reais de horista e todos os cenários de escalas `5x2`, `6x1`, `12x36`, intrajornada Art. 71, 7º dia OJ 410 e DSR Lei 605/49.
