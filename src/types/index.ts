export type Departamento = 'Fiscal' | 'Contábil' | 'Pessoal' | 'Pessoal/RH' | 'Financeiro' | 'Administrativo' | 'Outros' | 'Societário' | 'Geral';
export type StatusTarefa = 'Pendente' | 'Em Andamento' | 'Aguardando Envio' | 'Concluída' | 'Atrasada' | 'Pausada';
export type Prioridade = 'Baixa' | 'Normal' | 'Alta' | 'Urgente';
export type RegimeTributario = 'Simples Nacional' | 'Lucro Presumido' | 'Lucro Real' | 'MEI' | 'Isento';

export interface GuiaPagamentoTarefa {
  arquivo_nome: string;
  arquivo_url: string;
  arquivo_conteudo?: string; // Base64 / Data URL para download e envio como mídia
  arquivo_tamanho?: string;
  data_vencimento: string;
  valor?: number;
  enviado_email: boolean;
  enviado_whatsapp: boolean;
  email_destinatario?: string;
  telefone_destinatario?: string;
  data_envio: string;
}

export interface ComentarioItem {
  id: string;
  autor: string;
  data: string;
  texto: string;
}

export interface ContatoNotificacao {
  id: string;
  nome: string;
  telefoneOuGrupo: string;
  tipo: 'Individual' | 'Grupo';
  principal: boolean;
}

export interface DeclaracaoVinculadaCliente {
  declaracao_id: string;
  titulo: string;
  periodicidade: 'Mensal' | 'Trimestral' | 'Anual' | 'Eventual';
  data_inicio: string;
  dia_vencimento: number;
}

export interface HistoricoClienteItem {
  id: string;
  data: string;
  autor: string;
  tipo: 'Cadastro' | 'Edição' | 'Status' | 'Contrato' | 'Declaração' | 'WhatsApp';
  descricao: string;
}

export interface CredenciaisPortalCliente {
  email: string;
  senha: string;
  ativo: boolean;
  ultimo_acesso?: string;
}

export type TipoDocumentoLegal =
  | 'Contrato Social / Requerimento'
  | 'Inscrição Municipal (CCM)'
  | 'Inscrição Estadual (CADESP)'
  | 'Cartão CNPJ'
  | 'Alvará de Funcionamento'
  | 'Certificado Digital'
  | 'Procuração RFB / e-CAC'
  | 'Outros';

export interface DocumentoLegalCliente {
  id: string;
  tipo: TipoDocumentoLegal;
  nome: string;
  descricao?: string;
  arquivo_url: string;
  arquivo_conteudo?: string;
  arquivo_tamanho?: string;
  data_upload: string;
}

export interface TarefaEmpresaConfig {
  id: string;
  titulo: string;
  departamento: Departamento;
  periodicidade: Periodicidade;
  dia_limite: number;
  eh_processo?: boolean;
  etapas_padrao?: { titulo: string; ordem: number; cobrar_whatsapp?: boolean }[];
  ativo: boolean;
  declaracao_id?: string;
  observacoes?: string;
}

export interface Cliente {
  id: string;
  nome: string;
  cnpj_cpf: string;
  email: string;
  telefone: string;
  whatsapp?: string;
  drive_pasta_nome?: string; // Nome exato/abreviado da pasta do cliente no Google Drive (automação de guias)
  receber_guias_whatsapp?: boolean; // Se flegado, guias anexadas são enviadas automaticamente por WhatsApp
  contatos_notificacao?: ContatoNotificacao[]; // Múltiplos contatos (individuais ou grupos)
  regime_tributario: RegimeTributario;
  status: 'Ativo' | 'Inativo' | 'Suspenso';
  responsavel: string;
  honorario_mensal: number;
  dia_vencimento: number;
  endereco: string;
  observacoes?: string;
  data_inicio_contrato?: string;
  data_renovacao_contrato?: string;
  data_contrato?: string;
  validade_contrato?: string;
  particularidades_contrato?: string;
  contrato_assinado?: boolean;
  declaracoes_vinculadas?: DeclaracaoVinculadaCliente[];
  historico_alteracoes?: HistoricoClienteItem[];
  portal_acesso?: CredenciaisPortalCliente;
  documentos_legais?: DocumentoLegalCliente[];
  tarefas_empresa?: TarefaEmpresaConfig[];
  created_at: string;
}

export interface Colaborador {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  departamento: Departamento;
  status: 'Ativo' | 'Inativo';
  telefone: string;
  whatsapp?: string;
  data_admissao: string;
}

export interface Tarefa {
  id: string;
  titulo: string;
  descricao?: string;
  tipo: 'Recorrente' | 'Avulsa' | 'Automática';
  status: StatusTarefa;
  prioridade: Prioridade;
  cliente_id: string;
  cliente_nome: string;
  responsavel: string;
  responsavel_id?: string;
  data_prazo_legal: string; // Data final da obrigação (Risco de Multa)
  data_prazo_meta: string;  // Prazo interno da equipe
  categoria: Departamento;
  competencia: string; // Ex: "10/2026", "09/2026"
  tempo_gasto_minutos: number;
  observacoes?: string;
  motivo_atraso?: string;
  recorrencia_tipo?: 'Mensal' | 'Trimestral' | 'Anual' | 'Eventual' | 'Única';
  prazo_finalizacao?: string; // Prazo para finalização quando eventual
  tipo_execucao?: 'Tarefa' | 'Processo';
  declaracao_id?: string;
  processo_id?: string;
  data_conclusao?: string;
  prorrogacoes_count?: number;
  eh_pagamento?: boolean;
  guia_pagamento?: GuiaPagamentoTarefa;
  comentarios_lista?: ComentarioItem[];
  eh_processo?: boolean; // Habilita a tarefa como Gestão de Processos com etapas
  etapas_processo?: EtapaProcessoTarefa[];
  arquivos_anexos?: ArquivoEtapa[]; // Documentos/Guias fixados na tarefa
  created_at: string;
}

export interface ArquivoEtapa {
  id: string;
  nome: string;
  url: string;
  conteudo?: string; // Data URL / Base64 do arquivo
  tamanho?: string;
  data_upload: string;
}

export type FrequenciaCobrancaWhatsApp =
  | 'Diariamente'
  | 'Dia sim, dia não'
  | 'Semanalmente (Segundas-feiras)'
  | 'Quinzenalmente';

export interface ConfiguracaoCobrancaEtapa {
  habilitado: boolean;
  telefones: string[]; // 1 ou 2 números de WhatsApp
  mensagem_padrao: string;
  frequencia: FrequenciaCobrancaWhatsApp;
  horario_envio: string; // Fixo às 08:00
  ultimo_envio?: string;
  proximo_envio?: string;
  total_envios?: number;
}

export interface RetornoClienteSubtarefa {
  id: string;
  data: string;
  autor_cliente: string;
  comentario?: string;
  arquivos: ArquivoEtapa[];
}

export interface SubprocessoAtualizacao {
  id: string;
  texto: string;
  autor: string;
  data: string;
  tipo: 'Status' | 'Prorrogação' | 'Observação';
  justificativa?: string;
  prazo_anterior?: string;
  novo_prazo?: string;
}

export interface EtapaProcessoTarefa {
  id: string;
  titulo: string;
  descricao?: string;
  observacoes?: string;
  ordem: number;
  data_limite: string;
  responsavel?: string;
  concluida: boolean;
  data_conclusao?: string;
  arquivos: ArquivoEtapa[];
  cobrar_whatsapp: boolean;
  configuracao_cobranca?: ConfiguracaoCobrancaEtapa;
  retornos_cliente?: RetornoClienteSubtarefa[];
  atualizacoes?: SubprocessoAtualizacao[];
  prorrogacoes_count?: number;
}

export interface TarefaComentario {
  id: string;
  tarefa_id: string;
  tipo: 'Comentário' | 'Prorrogação' | 'Auditoria' | 'WhatsApp';
  texto: string;
  autor: string;
  novo_prazo?: string;
  prazo_anterior?: string;
  created_at: string;
}

export interface Processo {
  id: string;
  tarefa_id?: string;
  tarefa_titulo?: string;
  cliente_id: string;
  cliente_nome: string;
  nome: string;
  status: 'Ativo' | 'Pendente' | 'Concluído' | 'Pausado';
  progresso: number; // 0 - 100
  motivo_pausa?: string;
  created_at: string;
}

export interface SubtarefaProcesso {
  id: string;
  processo_id: string;
  titulo: string;
  concluida: boolean;
  ordem: number;
  responsavel?: string;
}

export type Periodicidade = 'Mensal' | 'Anual' | 'Trimestral' | 'Eventual';

export interface Declaracao {
  id: string;
  titulo: string;
  descricao?: string;
  categoria: Departamento;
  periodicidade: Periodicidade;
  prioridade: Prioridade;
  recorrente?: boolean; // Recorrência: Sim / Não
  ativo: boolean;
  dia_limite_padrao?: number;
  orgao_competente?: string;
}

export interface ContaPagar {
  id: string;
  descricao: string;
  fornecedor: string;
  categoria: string;
  valor: number;
  data_vencimento: string;
  data_pagamento?: string;
  status: 'Pendente' | 'Pago' | 'Cancelado';
  recorrencia: 'Único' | 'Mensal' | 'Anual';
  observacoes?: string;
  comprovante_url?: string;
}

export interface ContaReceber {
  id: string;
  descricao: string;
  cliente_id: string;
  cliente_nome: string;
  categoria: 'Honorário Mensal' | 'Serviço Avulso' | 'Consultoria';
  valor: number;
  data_vencimento: string;
  data_recebimento?: string;
  status: 'Pendente' | 'Pago' | 'Vencido' | 'Cancelado';
  provisao_mensal?: boolean; // Se foi gerado automaticamente a partir do MRR do cliente
  observacoes?: string;
}

export interface HonorarioItem {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  contato_nome?: string;
  contato_telefone?: string;
  competencia: string; // Competência de origem (ex: "09/2026", "10/2026")
  valor: number;
  data_vencimento: string; // Data de vencimento (ex: "2026-09-30", "2026-10-05")
  data_pagamento?: string; // Data da baixa/pagamento efetivo (ex: "2026-10-05")
  competencia_pagamento?: string; // Mês em que entrou no caixa/faturamento realizado (ex: "10/2026")
  status: 'Pendente' | 'Pago' | 'Vencido' | 'Cancelado';
  parcela_info?: string; // Ex: "Parcela 4/12"
  forma_pagamento?: 'PIX PicPay' | 'Boleto' | 'Transferência' | 'Dinheiro' | 'Outro';
  comprovante_url?: string;
  observacoes?: string;
  conciliado_ofx?: boolean;
  dias_atraso?: number;
  lembrete_3dias_antes_enviado?: boolean;
  cobranca_3dias_apos_enviado?: boolean;
  ultima_cobranca_whatsapp?: string;
  created_at: string;
}

export interface CustoVinculadoReceita {
  id: string;
  descricao: string;
  valor: number;
  pago: boolean;
  conciliado_ofx: boolean;
}

export interface ReceitaNaoRecorrente {
  id: string;
  cliente_id?: string;
  cliente_nome: string;
  titulo_servico: string; // Ex: Abertura de Empresa, Alteração Societária, Regularização
  valor_total: number;
  data_prevista: string;
  data_recebimento?: string;
  status: 'Previsto' | 'Recebido' | 'Cancelado';
  custos_vinculados: CustoVinculadoReceita[];
  conciliado_ofx: boolean;
  created_at: string;
}

export interface TransacaoOFX {
  id: string;
  fitid: string;
  tipo: 'DEBIT' | 'CREDIT';
  data: string;
  valor: number;
  descricao: string;
  conciliado: boolean;
  banco: 'PicPay Empresas' | 'Outro';
}

export interface ContaBancaria {
  id: string;
  nome: string;
  banco: string;
  tipo: 'Conta Corrente' | 'Poupança / Reserva' | 'Caixa Físico';
  saldo_inicial: number;
  data_saldo_inicial: string;
  saldo_atual: number;
  data_ultimo_ajuste?: string;
  chave_pix?: string;
  agencia?: string;
  numero_conta?: string;
  observacoes?: string;
}

export interface HistoricoAjusteSaldo {
  id: string;
  conta_id: string;
  conta_nome: string;
  data: string;
  saldo_anterior: number;
  novo_saldo: number;
  diferenca: number;
  motivo: string;
  responsavel: string;
}

export interface FuncionarioCliente {
  id: string;
  cliente_id: string;
  nome_completo: string;
  funcao: string;
  data_admissao: string;
  salario: number;
  status: 'Ativo' | 'Afastado' | 'Desligado';
  observacoes?: string;
}

export interface MovimentacaoFuncionario {
  id: string;
  cliente_id: string;
  funcionario_id?: string;
  funcionario_nome?: string;
  data_solicitacao: string;
  solicitado_por: string;
  data_efeito: string;
  tipo_alteracao: 'Admissão' | 'Férias' | 'Aumento Salarial' | 'Mudança de Cargo' | 'Rescisão' | 'Outros';
  valor_alteracao?: string;
  status: 'Pendente' | 'Em Análise' | 'Concluído';
  observacoes?: string;
}

// ==================== MÓDULO CRM ====================

export type CRMLeadEstagio = 'Novo Lead' | 'Contato Realizado' | 'Qualificação' | 'Diagnóstico' | 'Proposta Enviada' | 'Negociação' | 'Fechado' | 'Perdido' | string;

export interface MensagemAgendadaWhatsApp {
  id: string;
  data_hora_agendada: string;
  telefone: string;
  mensagem: string;
  status: 'Agendada' | 'Enviada' | 'Cancelada';
  created_at: string;
}

export interface CRMLead {
  id: string;
  nome: string;
  empresa: string;
  cpf_cnpj?: string;
  telefone: string;
  whatsapp?: string;
  email: string;
  origem: string;
  servico_interesse: string;
  estagio: CRMLeadEstagio;
  prioridade: Prioridade;
  valor_estimado: number;
  responsavel: string;
  data_proximo_followup?: string;
  observacoes?: string;
  tags?: string[];
  data_entrada: string;
  convertido_cliente_id?: string;
  radar_empresa_id?: string;
  mensagem_agendada?: MensagemAgendadaWhatsApp;
  justificativa_baixa?: string;
  motivo_baixa?: string;
  data_baixa?: string;
  dados_fiscais?: {
    razao_social?: string;
    nome_fantasia?: string;
    regime: string;
    optante_simples: boolean;
    optante_mei: boolean;
    tem_ade_ativo: boolean;
    prazo_regularizacao_dias?: number;
    tem_divida_pgfn: boolean;
    valor_divida_pgfn?: number;
    tipo_divida_pgfn?: string;
    tem_divida_estadual?: boolean;
    valor_divida_estadual?: number;
    uf?: string;
    municipio?: string;
    endereco_completo?: string;
    cnae_codigo?: string;
    cnae_descricao?: string;
    segmento?: string;
    socios?: { nome: string; qualificacao: string }[];
    possui_debito?: boolean;
    possui_whatsapp?: boolean;
    whatsapp_valido?: boolean;
    whatsapp_verificado_em?: string;
  };
}

export interface CRMProcedimentoTemplate {
  id: string;
  nome: string;
  descricao?: string;
  servico: string;
  etapas: {
    nome: string;
    ordem: number;
    prazo_dias: number;
    responsavel_padrao?: string;
    obrigatoria: boolean;
    documentos_exigidos?: string[];
  }[];
}

export interface CRMProcedimento {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  template_id?: string;
  nome: string;
  responsavel: string;
  prazo_final: string;
  servico: string;
  status: 'Em Andamento' | 'Concluído' | 'Atrasado';
  observacoes?: string;
  created_at: string;
}

export interface CRMProcedimentoEtapa {
  id: string;
  procedimento_id: string;
  nome: string;
  ordem: number;
  status: 'Pendente' | 'Em Andamento' | 'Concluída';
  responsavel: string;
  prazo: string;
  obrigatoria: boolean;
  observacoes?: string;
}

export interface CRMDocumento {
  id: string;
  cliente_id: string;
  cliente_nome?: string;
  procedimento_id?: string;
  etapa_id?: string;
  nome: string;
  tipo: 'Contrato Social' | 'Cartão CNPJ' | 'Certificado Digital' | 'Extrato Bancário' | 'Outros';
  status: 'Pendente' | 'Enviado' | 'Aprovado' | 'Rejeitado';
  observacao?: string;
  data_solicitacao: string;
  data_limite?: string;
  arquivo_url?: string;
}

export interface CRMEvento {
  id: string;
  titulo: string;
  descricao?: string;
  data_inicio: string;
  data_fim: string;
  tipo: 'Reunião' | 'Apresentação' | 'Diagnóstico' | 'Alinhamento' | 'Follow-up';
  lead_id?: string;
  cliente_id?: string;
  responsavel: string;
  local?: string;
  origem: 'Manual' | 'Google Agenda';
  google_event_id?: string;
}

// ==================== MÓDULO WHATSAPP & AUTOMAÇÃO ====================

export interface ModeloMensagemTarefa {
  id: string;
  tipo_chave: 'simples_nacional' | 'folha_pagamento' | 'dctfweb' | 'honorarios' | 'padrao' | string;
  nome: string; // Ex: "Tarefa do Simples Nacional", "Folha de Pagamento / Pró-Labore"
  descricao?: string;
  categoria_tarefa?: Departamento | 'Geral';
  palavras_chave: string[]; // Termos para detecção automática (ex: ["simples nacional", "das"])
  texto_template: string;
}

export interface WhatsAppConfig {
  conectado: boolean;
  status: 'CONNECTED' | 'DISCONNECTED' | 'CONNECTING' | 'QRCODE';
  numero_conectado?: string;
  nome_instancia?: string;
  api_provider: 'Evolution API' | 'Z-API' | 'Meta Cloud API' | 'WhatsApp Web / QR Code';
  auto_enviar_manha: boolean; // Disparo automático das 08:00
  hora_envio_manha: string;
  lembrete_dias_antes: number; // Ex: 1 dia antes
  cobranca_atraso_ativa: boolean;
  cobranca_documentos_ativa: boolean;
  api_url?: string;
  api_key?: string;
  instancia_id?: string;
  qrcode_base64?: string;
  qr_code?: string;
  ultima_sincronizacao?: string;
  dominio_publico?: string; // URL pública para links de guias (ex: https://gestup.vercel.app)
  modelos_mensagens?: ModeloMensagemTarefa[];
}

export interface WhatsAppMensagem {
  id: string;
  destinatario_tipo: 'Colaborador' | 'Cliente' | 'Lead';
  destinatario_nome: string;
  telefone: string;
  tipo_notificacao: 'Resumo Diário' | 'Lembrete Prazo' | 'Cobrança Atraso' | 'Documento Pendente' | 'Honorário';
  mensagem: string;
  status: 'Fila' | 'Enviada' | 'Entregue' | 'Lida' | 'Falha';
  data_envio: string;
  referencia_id?: string; // id da tarefa, documento ou lead
}

// ==================== MÓDULO RADAR FISCAL & CAPTAÇÃO ATIVA (RECEITA FEDERAL & PGFN) ====================

export type StatusRiscoFiscal = 'ADE_ATIVO' | 'DIVIDA_PGFN' | 'DEBITO_PREVIDENCIARIO' | 'ALERTA_PREVENTIVO' | 'REGULAR';
export type StatusContatoRadar = 'Novo' | 'Importado_CRM' | 'Contatado_WhatsApp' | 'Em_Negociacao' | 'Descartado';

export interface SocioEmpresaRadar {
  nome: string;
  qualificacao: string;
  faixa_etaria?: string;
}

export interface EmpresaRadarFiscal {
  id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia?: string;
  situacao_cadastral: 'Ativa' | 'Baixada' | 'Suspensa' | 'Inapta';
  data_abertura?: string;
  regime: 'Simples' | 'Simples Nacional' | 'MEI' | 'Regime Normal' | 'Lucro Presumido' | 'Lucro Real';
  optante_simples: boolean;
  optante_mei: boolean;
  
  // Status de Débitos e Alertas Fiscais
  tem_ade_ativo: boolean; // Ato Declaratório Executivo da Receita Federal (Risco de exclusão)
  data_ade?: string;
  prazo_regularizacao_dias?: number;
  motivo_ade?: string;
  
  tem_divida_pgfn: boolean; // Dívida Ativa da União (Procuradoria-Geral da Fazenda Nacional)
  valor_divida_pgfn: number;
  tipo_divida_pgfn?: 'Tributária' | 'Previdenciária' | 'FGTS' | 'Multa Eleitoral/Trabalhista' | 'Mista';
  inscricoes_pgfn_count?: number;
  
  tem_divida_estadual?: boolean;
  valor_divida_estadual?: number;
  
  // Localização e Endereço Completo
  uf: string;
  municipio: string;
  bairro?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  cep?: string;
  
  // Contatos para Abordagem
  telefone: string;
  telefone_secundario?: string;
  whatsapp?: string;
  email?: string;
  whatsapp_valido?: boolean; // true = WhatsApp ativo verificado, false = sem WhatsApp ou número fixo
  whatsapp_verificado_em?: string; // Data e hora da última validação via Evolution API
  whatsapp_jid?: string; // JID do WhatsApp (ex: 5519992080639@s.whatsapp.net)
  whatsapp_nome_perfil?: string; // Nome público do perfil retornado pela API do WhatsApp
  
  // Segmento e Atividade Econômica
  cnae_principal_codigo?: string;
  cnae_principal_descricao?: string;
  segmento?: string; // ex: 'Comércio Varejista', 'Restaurantes & Bares', 'Construção Civil', 'Serviços'
  
  // Quadro Societário (QSA)
  socios?: SocioEmpresaRadar[];
  socio_principal?: string;
  
  // Controle de Captação e CRM
  status_contato: StatusContatoRadar;
  lead_crm_id?: string;
  data_importacao_crm?: string;
  mensagens_enviadas_count: number;
  ultima_mensagem_data?: string;
  observacoes_captação?: string;
  
  // Potencial de Honorário de Regularização
  honorario_regularizacao_estimado?: number;
  honorario_mensal_sugerido?: number;
}

export interface FiltrosRadarFiscal {
  uf: string;
  municipio: string;
  termoBusca?: string;
  regime: 'todos' | 'simples' | 'mei' | 'normal';
  possuiDebitos: 'todos' | 'com_debitos' | 'sem_debitos';
  possuiWhatsapp?: 'todos' | 'com_whatsapp' | 'sem_whatsapp';
  statusRisco?: 'todos' | 'ade_ativo' | 'pgfn' | 'regular';
  faixaDebito?: 'todos' | 'ate_10k' | '10k_50k' | '50k_150k' | 'acima_150k';
  segmento?: string;
}

export interface ModeloMensagemCaptação {
  id: string;
  titulo: string;
  descricao: string;
  tipo_alvo: 'ADE_SIMPLES' | 'DIVIDA_PGFN' | 'MEI_DAS' | 'PREVENTIVO';
  texto: string;
}

// ==================== PORTAL DO CLIENTE & GESTÃO DOCUMENTAL ====================

export interface DocumentoPortalCliente {
  id: string;
  cliente_id: string; // ID do cliente ou 'todos'
  cliente_nome?: string;
  departamento: Departamento;
  pasta: string; // Ex: 'Extratos & Notas', 'Guias de Tributos', 'Folha de Pagamento', 'Societário & Contratos', 'CNDs & Certidões'
  nome: string;
  descricao?: string;
  arquivo_url: string;
  arquivo_conteudo?: string; // Base64 / Data URL
  arquivo_tamanho?: string;
  visivel_cliente: boolean;
  competencia?: string;
  data_vencimento?: string;
  created_at: string;
}

export interface SolicitacaoPortalCliente {
  id: string;
  cliente_id: string;
  cliente_nome: string;
  departamento: Departamento;
  assunto: string;
  descricao: string;
  prioridade: Prioridade;
  status: 'Pendente' | 'Em Andamento' | 'Concluída' | 'Cancelada';
  responsavel?: string;
  resposta_escritorio?: string;
  arquivos_anexos?: ArquivoEtapa[];
  created_at: string;
  updated_at?: string;
}

// ==================== CONTROLE DE ACESSO & RBAC ====================
export type UserRole = 'admin_socio' | 'operacional_dp' | 'fiscal_contabil';

// ==================== DEPARTAMENTO PESSOAL, SST & DIÁRIO DE BORDO ====================

export interface DPEmpresaConfig {
  id: string;
  empresa_id: string; // FK vinculada ao Cliente.id do GestUp
  sindicato_nome: string;
  mes_data_base_dissidio: number; // Mês 1 a 12
  ultimo_dissidio_conferido_ano: number; // Ex: 2026
  pgr_ppra_emissao?: string;
  pgr_ppra_vencimento?: string;
  pgr_ppra_anexo_url?: string;
  pgr_ppra_anexo_nome?: string;
  pcmso_emissao?: string;
  pcmso_vencimento?: string;
  pcmso_anexo_url?: string;
  pcmso_anexo_nome?: string;
  drive_folder_empresa_url?: string;
  updated_at?: string;
}

export type DPTipoContrato = 'CLT' | 'Experiencia' | 'Estagio' | 'Intermitente' | 'Pro-Labore';

export type DPStatusFuncionario =
  | 'Ativo'
  | 'Ferias'
  | 'Afastado_INSS'
  | 'Licenca_Maternidade'
  | 'Aviso_Previo'
  | 'Desligado';

export interface DPAlteracaoCampo {
  campo: string;
  label: string;
  valor_anterior: string;
  valor_novo: string;
}

export interface DPHistoricoAlteracaoFuncionario {
  id: string;
  data_hora: string; // ISO string
  alterado_por: string;
  motivo?: string;
  alteracoes: DPAlteracaoCampo[];
}

export interface DPFuncionario {
  id: string;
  empresa_id: string; // FK do Cliente
  nome_completo: string;
  cpf: string;
  rg?: string;
  pis_nis?: string;
  ctps?: string;
  data_nascimento?: string;
  telefone_whatsapp?: string;
  email?: string;
  cargo: string;
  cbo?: string;
  departamento?: string;
  salario_base: number;
  tipo_contrato: DPTipoContrato;
  jornada_trabalho: string;
  data_admissao: string;
  vencimento_exp_1?: string; // data_admissao + 44 dias
  vencimento_exp_2?: string; // data_admissao + 89 dias
  status: DPStatusFuncionario;
  data_desligamento?: string;
  drive_folder_funcionario_url?: string;
  ficha_registro_pdf_url?: string;
  ficha_registro_pdf_nome?: string;
  observacoes?: string;
  config_ponto?: DPConfigPontoFuncionario;
  historico_alteracoes?: DPHistoricoAlteracaoFuncionario[];
  created_at?: string;
}

export type DPCategoriaVencimento =
  | 'ASO_Admissional'
  | 'ASO_Periodico'
  | 'ASO_Retorno'
  | 'ASO_Mudanca_Funcao'
  | 'ASO_Demissional'
  | 'Ficha_EPI'
  | 'Ferias'
  | 'Decimo_Terceiro_1'
  | 'Decimo_Terceiro_2'
  | 'Aviso_Previo';

export type DPStatusVencimento = 'Em_Dia' | 'Alerta_Proximo' | 'Vencido' | 'Concluido_Historico';

export interface DPControleVencimento {
  id: string;
  funcionario_id: string;
  empresa_id: string;
  categoria: DPCategoriaVencimento;
  titulo_item: string;
  numero_ca_epi?: string;
  periodo_aquisitivo_inicio?: string;
  periodo_aquisitivo_fim?: string;
  data_realizacao_entrega?: string;
  data_vencimento_limite: string;
  status: DPStatusVencimento;
  anexo_comprovante_url?: string;
  anexo_comprovante_nome?: string;
  observacoes?: string;
}

export type DPTipoOcorrencia =
  | 'Falta_Injustificada'
  | 'Falta_Justificada_Atestado'
  | 'Atraso'
  | 'Saida_Antecipada'
  | 'Advertencia_Verbal'
  | 'Advertencia_Escrita'
  | 'Suspensao'
  | 'Hora_Extra_Autorizada'
  | 'Elogio_Destaque'
  | 'Outros';

export type DPCanalAutorizacao =
  | 'Grupo_WhatsApp'
  | 'Mensagem_Privada'
  | 'Email'
  | 'Presencial'
  | 'Atestado_Medico'
  | 'Nao_Aplicavel';

export type DPImpactoFolha =
  | 'Sem_Desconto_Abonado'
  | 'Descontar_Horas_Dias'
  | 'Descontar_DSR_e_Dia'
  | 'Banco_de_Horas';

export interface DPAnexoOcorrencia {
  id: string;
  nome_arquivo: string;
  url: string; // Base64 ou Link
  tipo_mime: string; // 'image/png' | 'image/jpeg' | 'application/pdf' | 'audio/mp3' | 'audio/ogg' | 'audio/mpeg'
  tamanho: string;
  data_upload: string;
}

export interface DPDiarioBordo {
  id: string;
  funcionario_id: string;
  empresa_id: string;
  data_ocorrencia: string;
  hora_ocorrencia?: string;
  tipo_ocorrencia: DPTipoOcorrencia;
  titulo_resumo: string;
  descricao_detalhada: string;
  minutos_atraso_ou_dias_falta?: string;
  abonar_ocorrencia: boolean;
  aprovado_por_nome?: string;
  canal_autorizacao: DPCanalAutorizacao;
  impacto_folha: DPImpactoFolha;
  anexos: DPAnexoOcorrencia[];
  registrado_por_usuario: string;
  created_at: string;
}

// ================= MÓDULO DE FECHAMENTO DE PONTO (PONTOMAIS / CLT / HORISTAS) =================

export type DPTipoJornadaPonto = 'horista_flexivel' | 'mensalista_fixa';
export type DPEscalaPonto =
  | 'horista_flexivel'
  | 'horista_8h'
  | '5x2_fixa'
  | '5x2_rotativa'
  | '5x2_ciclica'
  | '6x1_fixa'
  | '6x1_rotativa'
  | '12x36';
export type DPBaseCalculoVR = 'bruto' | 'liquido';
export type DPStatusFechamentoPonto = 'Rascunho' | 'Em Conferência' | 'Fechado';

/**
 * Meta diária em minutos inteiros por dia da semana (0=Dom, 1=Seg, ..., 6=Sáb).
 * Valor 0 indica dia de folga da escala (DSR ou folga compensada).
 */
export interface DPGradeSemanalMinutos {
  0: number;
  1: number;
  2: number;
  3: number;
  4: number;
  5: number;
  6: number;
}

/**
 * Semana individual dentro de um ciclo contínuo de escala (ex.: Semana A, B, C, D).
 */
export interface DPCicloSemanaGrade {
  label: string; // Ex: 'Semana A'
  grade: DPGradeSemanalMinutos; // 0 = Folga Prevista; >0 = Meta líquida em minutos (ex: 330 Dom–Qui, 360 Sex/Sáb)
}

/**
 * Escala cíclica contínua de N semanas (ex.: ciclo de 4 semanas A->B->C->D, onde a 5ª volta para A).
 * Usa data_inicio_semana_a (segunda-feira âncora) para calcular deterministicamente a semana em qualquer mês/ano.
 */
export interface DPCicloEscalaConfig {
  ativo: boolean;
  nome?: string;
  data_inicio_semana_a: string; // YYYY-MM-DD (Segunda-feira que inicia a Semana A)
  semanas: DPCicloSemanaGrade[];
}

export interface DPRegraVR {
  ativo: boolean;
  gatilho_minutos: number; // Ex: 360 (06:00) - regra estrita: > gatilho_minutos gera 1 VR
  base_calculo: DPBaseCalculoVR; // 'bruto' (Saída - Entrada) ou 'liquido' (Bruto - Pausa)
  aplicar_tolerancia_clt_vr: boolean; // Se true, excesso <= 10 min não dispara VR
  valor_unitario: number; // R$ por VR
}

export interface DPRegraHE {
  percentual_he_1: number; // Padrão: 50
  percentual_he_2: number; // Padrão: 100
  limite_diario_he_1_minutos?: number; // Ex: 120 min em HE 50% antes de virar HE 100% (CCT)
  domingo_he_100: boolean;
  feriado_he_100: boolean;
}

export interface DPRegraAdicionalNoturno {
  ativo: boolean;
  percentual: number; // Padrão: 20
  inicio_minutos: number; // Padrão: 1320 (22:00)
  fim_minutos: number; // Padrão: 300 (05:00)
  reducao_hora_noturna: boolean; // 52m30s (fator 60 / 52.5 = 8 / 7)
  prorrogacao_pos_05h: boolean; // Súmula 60, II, TST
}

export interface DPConfigPontoFuncionario {
  tipo_jornada: DPTipoJornadaPonto;
  tipo_remuneracao: 'mensal' | 'horista';
  valor_hora?: number; // Opcional; se omitido usa salario_base / divisor_mensal
  divisor_mensal: number; // Ex: 220, 180, 150
  jornada_diaria_minutos: number; // Ex: 355 (05:55), 360 (06:00), 480 (08:00)
  pausa_padrao_minutos: number; // Ex: 15 min
  descontar_pausa_sem_batida: boolean;
  jornada_minima_para_pausa_minutos: number; // Ex: 240 (4h)
  tolerancia_clt_ativa: boolean; // Art. 58 §1º CLT (5 min/batida, máx 10 min/dia)
  horario_habitual_entrada?: string; // Ex: '10:00' (para alerta de horário combinado)
  horario_habitual_saida?: string; // Ex: '15:55'
  regra_vr: DPRegraVR;
  regra_he: DPRegraHE;
  adicional_noturno: DPRegraAdicionalNoturno;
  // Extensão de Escalas CLT, Folgas Semanais, Intrajornada e DSR (campos opcionais retrocompatíveis)
  escala_tipo?: DPEscalaPonto;
  grade_semanal_minutos?: DPGradeSemanalMinutos; // Usado em escalas fixas (5x2_fixa, 6x1_fixa)
  ciclo_escala?: DPCicloEscalaConfig; // Escala cíclica contínua (ex.: 4 semanas A/B/C/D com data-âncora)
  folgas_minimas_semana?: number; // Ex: 2 na 5x2, 1 na 6x1/horista
  carga_semanal_minutos?: number; // Ex: 2640 (44h), 2400 (40h), 2160 (36h)
  fator_he_folga_compensada?: 50 | 100; // Ex: Sábado trabalhado na 5x2 (50% ou 100% conforme CCT)
  setimo_dia_he_100?: boolean; // OJ 410 SDI-1 TST: 7º dia consecutivo sem folga vai para HE 100%
  intervalo_minimo_acima_6h_min?: number; // Art. 71 CLT: 60 min (ou 30 min com CCT/ACT - Art. 611-A, III)
  calcular_dsr_horista?: boolean; // Lei 605/49 Art. 7º: DSR separado sobre horas normais de horista
  calcular_reflexo_dsr_he?: boolean; // Súmula 172 TST: reflexo de DSR sobre HE e Adicional Noturno
}

export interface DPFeriado {
  id: string;
  data: string; // YYYY-MM-DD
  nome: string;
  abrangencia: 'Nacional' | 'Estadual' | 'Municipal' | 'CCT';
  empresa_id?: string; // Se ausente, aplica a todas as empresas
  fator_he?: number; // Padrão 100
}

export interface PontoValoresPontomais {
  intervalo_min: number;
  faltantes_min: number;
  normais_min: number;
  he_50_min: number;
  he_100_min: number;
  noturno_min: number;
}

export interface PontoAlertaDia {
  id: string;
  nivel: 'critico' | 'atencao';
  codigo:
    | 'BATIDA_IMPAR'
    | 'INTERJORNADA_CURTA'
    | 'JORNADA_ACIMA_10H'
    | 'INTRAJORNADA_SUPRIMIDA'
    | 'SETIMO_DIA_CONSECUTIVO'
    | 'FOLGA_TRABALHADA'
    | 'FALTA_DIA_UTIL'
    | 'FOLGAS_SEMANAIS_INSUFICIENTES'
    | 'CASO_LIMITE_VR'
    | 'HORARIO_COMBINADO'
    | 'FERIADO_TRABALHADO'
    | 'DIVERGENCIA_PONTOMAIS';
  titulo: string;
  detalhe: string;
}

export interface PontoSemanaAuditoria {
  semana_inicio: string; // YYYY-MM-DD (Segunda ou 1º dia presente)
  semana_fim: string; // YYYY-MM-DD (Domingo ou último dia presente)
  label: string; // Ex: "02/11 a 08/11"
  dias_no_periodo: number;
  dias_trabalhados: number;
  folgas_cumpridas: number;
  folgas_exigidas: number;
  total_liquido_min: number;
  carga_semanal_meta_min: number;
  teve_falta: boolean;
  folga_insuficiente: boolean;
  teve_setimo_dia: boolean;
  alerta_resumo?: string;
}

export type PontoDecisaoFolgaTrabalhada =
  | 'pendente_validacao'
  | 'confirmada_he_folga'
  | 'folga_trocada';

export type PontoDecisaoFaltaDiaUtil =
  | 'pendente_validacao'
  | 'falta_injustificada_perde_dsr'
  | 'falta_justificada_atestado'
  | 'folga_compensada_troca';

export interface PontoAjusteManual {
  batidas_editadas?: string[]; // Lista ordenada de HH:MM
  horario_combinado_sem_falta?: boolean;
  forcar_vr?: 'padrao' | 'pagar' | 'nao_pagar';
  desconsiderar_dia?: boolean;
  decisao_folga?: PontoDecisaoFolgaTrabalhada; // Validação do gestor quando trabalhou em dia de folga da escala
  folga_trocada_para_data?: string; // YYYY-MM-DD (data destino quando decisao_folga === 'folga_trocada')
  decisao_falta?: PontoDecisaoFaltaDiaUtil; // Validação do gestor quando faltou em dia útil previsto
  validado_por?: string; // Ex: 'Luiz Gustavo', 'Igor'
  justificativa: string;
  alterado_por: string;
  data_hora: string;
}

export interface PontoDiaImportado {
  data: string; // YYYY-MM-DD
  dia_semana?: string;
  batidas_originais: string[]; // HH:MM em ordem cronológica
  intervalo_informado_min?: number;
  pontomais_original: PontoValoresPontomais;
  observacao_planilha?: string;
  ajuste_manual?: PontoAjusteManual;
}

export interface PontoDiaApurado {
  data: string; // YYYY-MM-DD
  eh_domingo: boolean;
  eh_feriado: boolean;
  feriado_nome?: string;
  tipo_dia?: 'util' | 'folga_escala' | 'dsr' | 'feriado';
  semana_ciclo_label?: string; // Ex: 'Semana A', 'Semana B', 'Semana C', 'Semana D'
  previsto_escala?: 'trabalho' | 'folga'; // O que estava programado no ciclo/grade antes de trocas
  status_auditoria_escala?:
    | 'conforme'
    | 'folga_trabalhada_pendente'
    | 'folga_trabalhada_confirmada'
    | 'folga_trocada_origem'
    | 'folga_trocada_destino'
    | 'falta_pendente_validacao'
    | 'falta_injustificada_dsr'
    | 'falta_justificada';
  folga_trocada_relacionada_data?: string; // YYYY-MM-DD (data par da troca de folga)
  validado_por?: string; // Gestor que validou a ocorrência (Luiz Gustavo / Igor)
  meta_dia_min?: number;
  intrajornada_suprimida_min?: number;
  dias_consecutivos_trabalhados?: number;
  batidas_efetivas: string[];
  batida_impar: boolean;
  tempo_bruto_min: number;
  pausa_descontada_min: number;
  origem_pausa: 'batida' | 'planilha' | 'automatica' | 'nenhuma';
  tempo_liquido_min: number;
  horas_normais_min: number;
  he_50_min: number;
  he_100_min: number;
  faltas_min: number;
  adicional_noturno_min: number; // Em minutos computados (com redução 52m30s se ativa)
  adicional_noturno_relogio_min: number; // Em minutos reais de relógio
  vr_devido: boolean;
  vr_motivo: string;
  interjornada_anterior_min?: number;
  divergencia_pontomais: boolean;
  resumo_divergencia?: string;
  alertas: PontoAlertaDia[];
}

export interface PontoResumoFinanceiro {
  valor_hora_base: number;
  total_bruto_min: number;
  total_liquido_min: number;
  total_normais_min: number;
  total_he_50_min: number;
  total_he_100_min: number;
  total_noturno_min: number;
  total_faltas_min: number;
  total_dias_trabalhados: number;
  total_vrs: number;
  valor_normais: number;
  valor_he_50: number;
  valor_he_100: number;
  valor_noturno: number;
  valor_desconto_faltas: number;
  valor_vr_total: number;
  valor_total_estimado: number;
  qtd_alertas_criticos: number;
  qtd_alertas_atencao: number;
  qtd_divergencias_pontomais: number;
  // Auditoria Trabalhista, DSR (Lei 605/49 + Súmula 172 TST) e Semanas
  dias_uteis_mes?: number;
  domingos_feriados_mes?: number;
  valor_dsr_normais?: number; // DSR separado de horista sobre horas normais
  valor_dsr_reflexo?: number; // Reflexo de DSR sobre HE 50%, HE 100% e Adic. Noturno
  total_intrajornada_suprimida_min?: number; // Art. 71 §4º CLT
  passivo_intrajornada_estimado?: number; // Alerta de risco trabalhista (não somado à folha normal)
  domingos_trabalhados_mes?: number;
  domingos_folgados_mes?: number;
  qtd_pendencias_gestor?: number; // Dias de folga trabalhada ou falta aguardando validação do gestor (Luiz/Igor)
  qtd_faltas_perda_dsr?: number; // Faltas injustificadas em dia útil com alerta de perda de DSR
  qtd_folgas_trabalhadas_confirmadas?: number;
  qtd_folgas_trocadas?: number;
  semanas_auditoria?: PontoSemanaAuditoria[];
}

export interface PontoApuracaoFuncionario {
  id: string;
  funcionario_id: string;
  funcionario_nome: string;
  nome_planilha_pontomais?: string;
  config_aplicada: DPConfigPontoFuncionario;
  dias_importados: PontoDiaImportado[];
  dias_apurados: PontoDiaApurado[];
  resumo: PontoResumoFinanceiro;
}

export interface DPFechamentoPonto {
  id: string;
  empresa_id: string;
  empresa_nome: string;
  competencia: string; // MM/AAAA
  periodo_inicio?: string;
  periodo_fim?: string;
  status: DPStatusFechamentoPonto;
  arquivo_origem_nome?: string;
  apuracoes: PontoApuracaoFuncionario[];
  created_at: string;
  updated_at: string;
  fechado_por?: string;
  fechado_em?: string;
}

// ================= MÓDULO DE AUTOMAÇÃO DE GUIAS (DRIVE WEBHOOK + CENTRAL DE ENVIOS) =================

export type AutomacaoFilaStatus =
  | 'pendente_aprovacao'
  | 'aprovado_email'
  | 'enviado_email'
  | 'enviado_whatsapp'
  | 'concluido'
  | 'erro'
  | 'descartado';

export interface AutomacaoFilaGuia {
  id: string;
  drive_file_id: string;
  drive_file_url: string;
  nome_arquivo: string;
  caminho_pasta: string;
  pasta_cliente_nome: string;
  cliente_id: string | null;
  tipo_imposto: string;
  competencia: string; // MM/AAAA
  alerta_divergencia: string | null;
  tarefa_id: string | null;
  status: AutomacaoFilaStatus;
  erro_log: string | null;
  whatsapp_enviado_em?: string | null;
  whatsapp_enviado?: boolean;
  email_enviado?: boolean;
  created_at: string;
  updated_at: string;
  enviado_em: string | null;
  // Campos enriquecidos em tempo de consulta (JOIN lógico com gestup_v2_clientes / gestup_v2_tarefas)
  cliente_nome?: string | null;
  cliente_email?: string | null;
  cliente_whatsapp?: string | null;
  tarefa_titulo?: string | null;
  tarefa_status?: StatusTarefa | null;
}

export interface AutomacaoEmailTemplate {
  id: string;
  tipo_imposto: string; // Ex: 'Simples Nacional', 'INSS', 'FGTS', 'Padrão'
  assunto: string;
  corpo_texto: string;
  usar_assinatura_padrao: boolean;
  assinatura_personalizada?: string;
}

export interface AutomacaoTemplatesEmailConfig {
  assinatura_padrao: string;
  templates: AutomacaoEmailTemplate[];
  updated_at?: string;
}



