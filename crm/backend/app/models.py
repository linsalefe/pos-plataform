"""Tabelas do CRM (`crm_*`). Metadata PRÓPRIA: o `create_all` daqui nunca toca nas do Hub.

RELÓGIO ÚNICO: tudo aqui é horário de São Paulo, naive. A Exact manda `registerDate`,
`saleDate`, `createdAt` em UTC (com Z) e `startTime` de reunião em hora de parede (sem Z);
o sync converte os UTC para SP na entrada, então nada aqui precisa de conversão na leitura.

PARALELO x NATIVO, por funil (`crm_funis.modo`; o valor 'espelho' é o paralelo):
  * paralelo (padrão, fase de transição): a Exact continua sendo usada e o CRM tem a
    PRÓPRIA etapa (`crm_leads.etapa`). O CRM nunca escreve etapa na Exact (a API nem
    permite: TESTE_CHANGEFUNNEL_20260824.md). Regra "o último movimento vale":
      - lead nunca movido no CRM (`etapa_crm_em` nulo) segue a etapa da Exact;
      - movido no CRM, fica onde o CRM pôs até a Exact registrar uma transição MAIS NOVA
        (`etapa_exact_desde > etapa_crm_em`); aí volta a seguir a Exact.
    `etapa_exact` / `funil_exact_id` guardam sempre o que está na Exact.
  * nativo: o CRM manda e ignora movimentos da Exact. É a virada final, funil a funil.
"""
from sqlalchemy import (BigInteger, Boolean, Column, DateTime, Integer, MetaData, Numeric,
                        String, Text, UniqueConstraint, Index)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import declarative_base
from sqlalchemy.sql import text

Base = declarative_base(metadata=MetaData())
AGORA_SP = text("(now() AT TIME ZONE 'America/Sao_Paulo')")


class Funil(Base):
    __tablename__ = "crm_funis"
    id = Column(Integer, primary_key=True)               # id da Exact
    nome = Column(String(120), nullable=False)
    ativo = Column(Boolean, nullable=False, default=True)
    modo = Column(String(10), nullable=False, default="espelho", server_default="espelho")
    ordem = Column(Integer, nullable=False, default=0, server_default="0")
    nome_exact = Column(String(120))                     # nome na Exact (o `nome` pode ser editado no CRM)
    editado = Column(Boolean, nullable=False, default=False, server_default="false")


class Etapa(Base):
    __tablename__ = "crm_etapas"
    id = Column(Integer, primary_key=True)               # id da Exact
    funil_id = Column(Integer, nullable=False, index=True)
    nome = Column(String(120), nullable=False)           # como vem da Exact (com espaços)
    posicao = Column(Integer, nullable=False, default=0)
    gate_type = Column(Integer)
    ativo = Column(Boolean, nullable=False, default=True)
    tipo = Column(String(10), nullable=False, default="aberta")   # aberta | ganho | perdido
    nome_exact = Column(String(120))
    editado = Column(Boolean, nullable=False, default=False, server_default="false")   # ver funis.py


class Vendedor(Base):
    """Usuário da Exact (SDR ou consultora). `user_id` liga ao login do Hub/CRM."""
    __tablename__ = "crm_vendedores"
    id = Column(Integer, primary_key=True)               # id da Exact
    nome = Column(String(200), nullable=False)
    email = Column(String(200), index=True)
    ativo = Column(Boolean, nullable=False, default=True)
    papel = Column(String(20), nullable=False, default="outro", server_default="outro")
    user_id = Column(Integer, nullable=True)


class Produto(Base):
    __tablename__ = "crm_produtos"
    id = Column(Integer, primary_key=True)
    nome = Column(String(255), nullable=False)
    valor = Column(Numeric(12, 2))
    tipo = Column(String(40))


class MotivoDescarte(Base):
    __tablename__ = "crm_motivos_descarte"
    id = Column(Integer, primary_key=True)
    nome = Column(String(255), nullable=False)
    ativo = Column(Boolean, nullable=False, default=True)


class Lead(Base):
    __tablename__ = "crm_leads"
    id = Column(BigInteger, primary_key=True)            # id do lead na Exact
    nome = Column(String(255), nullable=False)
    telefone1 = Column(String(40))
    telefone2 = Column(String(40))
    telefone_chave = Column(String(10), index=True)      # DDD + últimos 8 (igual ao Hub)
    email = Column(String(255))
    funil_id = Column(Integer, index=True)
    etapa = Column(String(120), index=True)
    etapa_desde = Column(DateTime)                       # quando entrou na etapa atual
    sdr_id = Column(Integer, index=True)
    sdr_nome = Column(String(200))
    origem = Column(String(200))
    sub_origem = Column(String(200), index=True)
    cidade = Column(String(120))
    estado = Column(String(40))
    link_publico = Column(Text)
    link_mkt = Column(Text)
    registrado_em = Column(DateTime, index=True)
    atualizado_em = Column(DateTime, index=True)
    dados = Column(JSONB)                                # payload cru da Exact
    # Campos só do CRM (o sync nunca escreve):
    responsavel_user_id = Column(Integer, index=True)
    valor_previsto = Column(Numeric(12, 2))
    etapa_crm_em = Column(DateTime)                      # último movimento feito no CRM
    # Espelho fiel da Exact (o sync sempre escreve):
    etapa_exact = Column(String(120))
    funil_exact_id = Column(Integer)
    etapa_exact_desde = Column(DateTime)
    sincronizado_em = Column(DateTime, server_default=AGORA_SP)


class LeadEtapa(Base):
    """Histórico de etapas. Da Exact (LeadPipelineStages) ou movimento nativo do CRM."""
    __tablename__ = "crm_lead_etapas"
    id = Column(BigInteger, primary_key=True)            # id da Exact; nativo usa negativo
    lead_id = Column(BigInteger, nullable=False, index=True)
    de = Column(String(120))
    para = Column(String(120))
    funil_de = Column(Integer)
    funil_para = Column(Integer, index=True)
    em = Column(DateTime, nullable=False, index=True)
    ciclo = Column(Integer)
    descarte = Column(Boolean, nullable=False, default=False)
    origem = Column(String(10), nullable=False, default="exact")
    usuario_id = Column(Integer)
    motivo = Column(String(255))                         # perda registrada no CRM
    valor = Column(Numeric(12, 2))                       # ganho registrado no CRM


class Reuniao(Base):
    __tablename__ = "crm_reunioes"
    id = Column(BigInteger, primary_key=True)            # id da reunião na Exact
    lead_id = Column(BigInteger, index=True)
    lead_nome = Column(String(255))
    tipo = Column(String(20), index=True)                # Vigente | Concluido | Cancelada | NaoOcorreu
    modalidade = Column(String(40))
    inicio = Column(DateTime, index=True)                # hora de parede SP
    fim = Column(DateTime)
    consultora_email = Column(String(200), index=True)
    consultora_nome = Column(String(200))
    sdr_email = Column(String(200), index=True)
    sdr_nome = Column(String(200))
    criada_em = Column(DateTime, index=True)
    descricao = Column(Text)
    link = Column(Text)


class Venda(Base):
    __tablename__ = "crm_vendas"
    id = Column(BigInteger, primary_key=True)
    lead_id = Column(BigInteger, index=True)
    data = Column(DateTime, index=True)
    etapa = Column(String(120))
    ciclo = Column(Integer)
    valor = Column(Numeric(12, 2))
    produtos = Column(JSONB)
    consultora_email = Column(String(200), index=True)
    consultora_nome = Column(String(200))
    sdr_email = Column(String(200), index=True)
    sdr_nome = Column(String(200))


class Tarefa(Base):
    __tablename__ = "crm_tarefas"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    exact_id = Column(BigInteger, unique=True)           # NULL = tarefa criada no CRM
    lead_id = Column(BigInteger, index=True)
    titulo = Column(String(255), nullable=False)
    descricao = Column(Text)
    nota = Column(Text)
    vence_em = Column(DateTime, index=True)
    status = Column(String(20), nullable=False, default="aberta", index=True)  # aberta | concluida
    concluida_em = Column(DateTime)
    responsavel_email = Column(String(200), index=True)
    responsavel_user_id = Column(Integer, index=True)
    criada_em = Column(DateTime, server_default=AGORA_SP)
    atualizada_em = Column(DateTime, server_default=AGORA_SP)
    origem = Column(String(10), nullable=False, default="crm")


class Atividade(Base):
    """O que o comercial fez com o lead: ligação, WhatsApp, e-mail, nota."""
    __tablename__ = "crm_atividades"
    id = Column(BigInteger, primary_key=True, autoincrement=True)
    lead_id = Column(BigInteger, nullable=False, index=True)
    tipo = Column(String(20), nullable=False, index=True)       # ligacao | whatsapp | email | nota
    resultado = Column(String(30))     # ligação: atendeu | nao_atendeu | caixa_postal | numero_invalido
    descricao = Column(Text)
    duracao_seg = Column(Integer)
    usuario_id = Column(Integer, index=True)
    usuario_nome = Column(String(200))
    criado_em = Column(DateTime, nullable=False, server_default=AGORA_SP, index=True)
    exact_timeline = Column(Boolean, nullable=False, default=False)


class SyncEstado(Base):
    __tablename__ = "crm_sync"
    recurso = Column(String(40), primary_key=True)
    cursor = Column(String(60))
    ultimo_inicio = Column(DateTime)
    ultimo_fim = Column(DateTime)
    ok = Column(Boolean)
    itens = Column(Integer)
    erro = Column(Text)
