# Changelog

Todas as alterações importantes da Nivra serão documentadas neste arquivo. O formato segue os princípios do [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o projeto adota [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## Lumi no celular

- No celular a Lumi abre como chat em tela cheia, com voltar, nova conversa e um
  painel de conversas e memórias.

## Leitura e espaçamento

- "Importar extrato" e "Contas e receitas fixas" ganharam espaço interno.
- Importar um extrato agora abre uma confirmação no meio da tela; erros aparecem junto do botão.
- Letras pequenas um ponto maiores; botões de ícone mais separados.
- Cartão de conta com os botões em linha própria.
- Campos do formulário de transação não saem mais do cartão; nomes longos quebram linha.
- Sem rolagem lateral em celulares de 320 px.

## Desempenho

- A API passa a rodar em São Paulo (`gru1`), ao lado do banco de dados.
- O limitador de requisições não segura mais as outras requisições enquanto
  consulta o banco.

## [Unreleased]

### Correções

- **Extrato em CSV e OFX do mesmo período não duplica mais**: o OFX passa a usar
  a mesma chave do CSV (id do banco + valor). Antes, importar os dois arquivos
  do mesmo extrato do Nubank lançava tudo de novo, e no OFX um estorno com o
  mesmo id da compra era descartado. Lançamentos já importados com a chave
  antiga do OFX continuam reconhecidos na reimportação.

### Experiência do dia a dia

- **Lançamento rápido**: o "+" do celular abre uma janela com valor, categoria,
  descrição, conta e data; salva e já deixa pronto para o próximo. Painel e
  Transações se atualizam sozinhos.
- **Importar extrato**: escolher ou arrastar o arquivo, a Nivra lembra a última
  conta usada e há um guia de como baixar o extrato em cada banco.
- **Painel**: cada categoria mostra a média dos últimos 3 meses com gastos e
  destaca quando passou dela; novos avisos de orçamento estourado, orçamento
  quase no limite e categoria acima da média.
- **Transações**: "Selecionar" para mudar a categoria de várias de uma vez
  (manuais e do extrato; parcelas ficam de fora), com `POST /api/transactions/bulk-category`.
- **App instalável**: service worker que guarda só os arquivos do site (nunca a
  API) e abre a Nivra mesmo com internet ruim; cartão "App no celular" em Configurações.
- **Enviar sugestão**: formulário em Ajuda (e atalho em Configurações) que manda a
  mensagem para `SUPPORT_EMAIL` com nome e e-mail de quem escreveu; limite de 5 por hora.

### Visual, movimento e acessibilidade

- **Marca própria**: o porquinho deu lugar a um "N" cujo último traço termina
  num ponto, em degradê índigo/violeta (menu, login, favicon, ícones do app e
  imagem de compartilhamento). Cartão de saldo, login e landing ganharam as
  "linhas de nível" no fundo.
- **Movimento**: páginas entram em sequência, barras se preenchem, o saldo do
  Início sobe até o valor, janelas e o menu "Mais" deslizam. Tudo desligado
  com "reduzir movimento", inclusive as rolagens feitas por script. A contagem
  do saldo re-renderiza só o número (antes redesenhava o Início inteiro).
- **Contraste e foco**: texto secundário, verde e vermelho dos valores passam
  4,5:1; contorno de foco sólido de 2 px.
- **Correções da segunda auditoria**: o texto de "Importar extrato" não fica
  mais por cima do título; no tema escuro os botões principais usam texto
  escuro (contraste 2,98:1 antes).
- **Celular**: em Transações o formulário e os filtros começam recolhidos e a
  lista aparece antes; o cadastro mostra o botão na primeira tela; campos de
  valor abrem o teclado com vírgula; no iPhone a página não dá mais zoom quando
  o teclado abre.
- **Cadastro**: Termos e Privacidade abrem em nova aba, sem apagar o formulário.
- **Início**: "Transações recentes" logo depois dos avisos; o tema escuro não
  pisca claro ao abrir.

## [1.0.0] - 2026-12-04

Primeira versão estável, pronta para outras pessoas usarem. Notas completas em
[docs/releases/v1.0.0.md](docs/releases/v1.0.0.md).

### Versão 1.0 (04/12/2026)

- **Sem "Alpha"**: selos, rodapés e textos de piloto removidos. Versão 1.0.0
  em `package.json`, `pyproject.toml` e na API, mostrada no rodapé e em Configurações.
- **Página inicial pública** (`/`) com recursos, passos, privacidade e perguntas
  frequentes; `/signup` abre direto o cadastro; 404 próprio para visitantes.
- **Cadastro**: confirmar senha, indicação de força e aceite obrigatório dos
  Termos e da Política de Privacidade.
- **LGPD**: excluir a conta (senha + digitar EXCLUIR; apaga tudo, com e-mail de
  confirmação), baixar todos os dados (ZIP com um CSV por tipo de registro) e
  página de Ajuda e contato (`SUPPORT_EMAIL`). Termos e Privacidade reescritos.
- **Configurações**: editar o nome, tema Automático/Claro/Escuro, versão.
- **Lumi** some do menu para quem não tem acesso (sem página "Em breve").
- **Conexão bancária ao vivo (Pluggy)** desligada na Vercel por padrão
  (`OPEN_FINANCE_CONNECT_ENABLED`); importar extrato continua. O widget só é
  baixado onde a conexão está ligada.
- **Marca**: ícone, ícone de tela inicial, manifesto, imagem de compartilhamento,
  título por página, fonte do sistema e tela de carregamento com a marca.
- **Desempenho**: todas as páginas carregam sob demanda; bibliotecas em
  pedaços separados (JS inicial de ~460 kB para ~330 kB, ~100 kB comprimido).
- **Segurança**: Content-Security-Policy e `X-Frame-Options: DENY`; erros de
  tela são registrados sem dados pessoais (`/api/public/client-errors`) e
  mostram um código para o suporte; aba antiga recarrega sozinha após uma nova versão.
- **Operação**: tarefas diárias da Vercel para recorrências e limpeza de
  notificações (só rodam com as flags e `CRON_SECRET`); a Vercel instala com
  `constraints.txt`; novo endereço `nivrafinancas.vercel.app`, com o antigo
  redirecionando.
- Primeiros passos só no Início, somem quando concluídos; aviso de e-mail pode
  ser ocultado; textos técnicos trocados por linguagem simples.

### Saldo pelo extrato e caixinha automática (03/12/2026)

- **Saldo pelo extrato** (Editar conta): saldo real numa data + lançamentos do
  extrato depois dela + lançamentos manuais mais novos que o último extrato.
  O que já está no extrato não conta duas vezes; desligar volta ao cálculo
  antigo. Contas ligadas a banco conectado continuam com o saldo do banco;
- **caixinha ligada**: as "Aplicação RDB"/"Resgate RDB" do extrato movem o
  saldo entre a conta e a caixinha escolhida. Uma caixinha sem configuração
  começa do saldo que já mostrava;
- nova tabela `saldo_extrato_contas` (migração aditiva `a2b3c4d5e6f7`);
- textos: o cartão de importação explica quando o extrato muda o saldo; a
  opção de regra de categoria usa singular quando há só mais um lançamento;
  a caixa de seleção fica alinhada ao texto.

### Categorização automática dos lançamentos do banco e de extratos (03/12/2026)

- **Regras por estabelecimento**: ao mudar a categoria de um lançamento vindo
  do banco, "aplicar também aos outros" cria uma regra (ex.: todo gasto em
  "EMPORIO NEVADA" vai para Mercado). A regra vale para os lançamentos já
  importados e para os próximos extratos; gastos e recebimentos têm regras
  separadas e estornos seguem a regra de gastos (abatem a mesma categoria);
- regras escolhidas para "Transferências" tiram os lançamentos dos totais;
- **palpites seguros** para gastos sem categoria do banco, por palavra inteira
  no nome (supermercado, pizzaria, delivery, Spotify, farmácia, pet shop...).
  Uma escolha do usuário sempre vence o palpite. Recebimentos sem categoria
  do banco aparecem como Renda, como já contavam nos totais;
- Configurações > Categorias lista as regras e permite apagá-las (com
  confirmação); apagar devolve os lançamentos à categoria do banco;
- nova tabela `regras_categoria` (migração aditiva `f1a2b3c4d5e6`); nenhum
  dado bancário é reescrito, as regras são aplicadas na leitura.

### Transações, recorrentes, Lumi e Open Finance (03/12/2026, segunda rodada)

Transações:
- **Exportar CSV** com os filtros atuais (BOM, ";" e vírgula decimal, para
  Excel/Sheets em pt-BR); fórmulas em descrições são neutralizadas; limite de
  10.000 linhas e de 20 exportações por hora;
- **busca por valor** ("54,90", "R$ 1.234,56") e faixa de valor mín./máx.;
  períodos rápidos (Este mês, Mês passado, Últimos 30 dias, Este ano); os
  filtros ficam na URL (link e voltar funcionam) e podem ser **salvos** neste
  navegador;
- **Evolução mensal** no Início: entradas, gastos e resultado em 6 ou 12 meses
  (gráfico próprio em SVG, com tabela acessível); cada mês abre suas
  transações. Substitui o cartão de 4 barras;
- **Transações recorrentes** (migration `c8d9e0f1a2b3`): aluguel, assinaturas,
  salário. A Nivra registra as próximas até o fim do mês seguinte; as futuras
  só contam no saldo quando a data chega. Editar muda só as futuras (as
  ajustadas à mão ficam); pausar/excluir removem as futuras e mantêm o
  passado. "Todo mês" no formulário, seção "Recorrentes" e "Tornar recorrente"
  nas recorrências detectadas do Início. Job opcional
  `GET /api/internal/jobs/recurrences` (`RECURRENCE_JOBS_ENABLED`); sem cron, o
  app gera ao abrir.

Lumi (migration `d9e0f1a2b3c4`):
- passa a ver **orçamentos, metas e recorrências** cadastrados;
- entende **pedidos livres** ("gastei 50 no mercado ontem"): o modelo só
  preenche os campos de uma proposta; o servidor valida conta, categoria,
  valor e data, e nada é registrado sem o usuário confirmar no cartão;
- cartões de proposta ficam salvos na conversa e reabrem **só para leitura**
  (o token de confirmação nunca é guardado); perguntas sem resposta ficam
  marcadas com "Tentar novamente" e fora do contexto do modelo;
- limites são checados **antes** de salvar a mensagem; **limite diário de
  tokens** por usuário (`LUMI_DAILY_TOKEN_BUDGET`, padrão 60.000) para o plano
  gratuito do provedor;
- "Salvar memória", "Apagar todas as conversas/memórias" com confirmação;
  respostas com listas, tabelas, negrito e valores destacados (sem HTML cru);
  sugestões a partir dos dados do mês e "Perguntar à Lumi" nos avisos do
  Início; textos de "somente leitura" seguem as flags reais.

Open Finance (continua em demonstração; migration `e0f1a2b3c4d5`):
- **Desconectar** (revoga na Pluggy) mantendo o que já foi conciliado ou
  **apagando os dados importados**; **Reconectar** quando o banco pede novo
  login, confirmação ou o acesso expira, com a mensagem real do motivo;
- "Atualizar dados" também pede dados novos ao banco; conexões e contas vêm
  numa única chamada;
- **mudar a categoria** de um lançamento do banco (vale para histórico,
  relatórios, orçamentos e Lumi); **desfazer uma conciliação**;
- **importar extrato OFX/CSV** (gratuito): prévia antes de importar,
  reimportar não duplica, passa pela mesma revisão de correspondências e não
  muda o saldo da conta;
- a revisão de correspondências e a exclusão de parcelamento usam a
  confirmação da Nivra (fim dos últimos `window.confirm`).

Importação de extrato do banco (regras):
- chave de cada lançamento = Identificador + Valor (o estorno repete o
  identificador da compra), única por usuário; reimportar não duplica;
- "Aplicação RDB"/"Resgate RDB" são transferências internas (fora de renda e
  gasto); estornos e reembolsos abatem o gasto (despesa negativa, nunca
  renda); "Pagamento de fatura" fica neutro quando há compras de cartão na
  Nivra (senão conta como gasto, para não sumir);
- valores sempre em `Decimal`; o extrato nunca muda o saldo da conta;
- simulação com totais por mês, tipos e possíveis duplicatas (manuais ou do
  banco, mesmo valor e data ±1 dia), sem exibir descrições;
- `python -m scripts.import_statement` para um único usuário por e-mail:
  simula por padrão, grava só com `--apply --backup-feito`, para se o e-mail
  não existir ou repetir, nunca cria conta, `--desfazer` remove o extrato;
- extratos (`extrato*.csv`, `*.ofx`) e `backups/` no `.gitignore`.

Fora desta rodada, por decisão registrada: tolerância de valor na conciliação
(uma regra existente exige valor exato), mapa por ID de categoria da Pluggy
(sem a tabela oficial de IDs) e sincronização incremental (a sincronização
atual remove o que some do retrato completo).

### Refinamento do site e Gastos por categoria (03/12/2026)

- **Gastos por categoria** no Início: barras com valor e participação de cada
  categoria no mês, linha "Outras N categorias" e total igual a "Gastos"
  (transferências fora). Cada linha abre Transações já filtradas. A API de
  insights passa a devolver `expense_total`, `other_expense_total` e
  `other_expense_category_count`;
- Início: "Resultado do mês" com sinal e cor, e "Déficit do mês" quando
  negativo (antes mostrava R$ 0,00 "Economizado"); "Sua atenção" subiu;
  transações recentes buscadas com limite; aviso da Lumi só quando ela está
  desligada; saudação sem vírgula solta;
- confirmações próprias da Nivra no lugar de `window.confirm` (exclusões,
  desativações, pagamento de fatura com conta, saldo e data, memórias e
  conversas da Lumi, categorias); erros de formulários aparecem dentro do
  modal; modais prendem o foco, fecham só o de cima com Esc e devolvem o foco
  a quem os abriu;
- toda falha de carregamento tem "Tentar novamente"; nenhuma tela mostra
  "vazio" enquanto carrega; queda da API ao abrir o app mostra "Não foi
  possível conectar" com nova tentativa, em vez de mandar para o login;
- "Transações" em todo o app (menus, botões, ações dos alertas); filtros por
  URL (`tipo`, `categoria`, `conta`, `periodo=mes`, `de`, `ate`); a etiqueta
  de parcela abre o parcelamento; "Novo parcelamento" já abre a forma
  Parcelado; lista de parcelamentos não aparece mais duplicada;
- Primeiros passos mostram o progresso real (antes, três "concluído" fixos);
- Cartões não rola mais a página até "Nova compra" ao abrir; cancelar a
  edição de compra volta para a fatura; barra de limite acessível;
- Lumi: estados de carregamento, vazio e erro na lista de conversas, erros
  visíveis ao excluir, faixa horizontal no celular;
- cadastro e senhas: mostrar/ocultar senha, campos obrigatórios, conferência
  de senhas iguais, link para pedir novo link de redefinição, reenviar
  verificação de e-mail;
- base visual: escala de texto, espaçamento e raios em tokens, cores do tema
  escuro sem valores fixos, contraste de textos pequenos, ícones decorativos
  ocultos para leitores de tela, botões só com ícone sempre com nome.

### Recuperação após falha do pendrive (20/11/2026)

- o checkout original em `F:` (pendrive USB FAT32) corrompeu; o projeto foi
  reconstruído em `C:\projetos\controle_de_financas` a partir do GitHub
  (`359b8d9`), dos patches P10/P11 registrados nos logs do Codex e dos
  checkpoints do Claude Code; o resultado bate linha a linha com o resumo do
  diff registrado antes da falha (80 arquivos, +1350/−276);
- `services/civil_date.user_timezone` usa o fuso padrão (nunca UTC) quando a
  leitura do perfil falha, com log de aviso; antes, a Lumi quebrava sem banco;
- `constraints.txt` fixa as versões Python validadas; o CI instala com
  `-c constraints.txt` para resultados reproduzíveis.

### Prontidão de release (20/11/2026, segunda passada)

- fuso horário por usuário: `usuarios.fuso_horario` (migration `b7c8d9e0f1a2`,
  padrão `America/Sao_Paulo`) e `services/civil_date.py` como única fonte do
  "hoje" financeiro; saldos, parcelas, faturas, orçamentos, metas, histórico,
  insights e Lumi deixam de usar `CURRENT_DATE`/`date.today()` (UTC). O
  frontend calcula "hoje" no mesmo fuso do perfil; cadastro envia o fuso do
  navegador; Configurações → Perfil permite trocar (`PUT /api/auth/timezone`).
  Reproduzido ao vivo às 21h17 de Brasília: transferência de "amanhã" já
  entrava no saldo; corrigido;
- cookies `Secure` também no Preview (HTTPS); `vercel dev` segue sem `Secure`;
- cadastro com e-mail existente: mantém 409 (compatibilidade), limita 3
  conflitos por IP/hora e avisa o dono do e-mail (no máximo 1 aviso por dia,
  sem token);
- gates PostgreSQL atualizados: head dinâmico, aceitam servidor local
  descartável e rodam no CI; os 10 gates passaram em PostgreSQL 16 local;
- dashboard não mostra erro de saldo enquanto carrega; "Novembro de 2026" sem
  "De" maiúsculo; ações de metas agrupadas;
- `tzdata` declarado em `requirements.txt`/`pyproject.toml`; runbook de
  release e recuperação em `docs/release-runbook.md`.

### Auditoria de handover (20/11/2026)

- orçamento: quando `FINANCIAL_ALERTS_ENABLED=true`, despesas manuais, compras
  de cartão, parcelamentos e ações confirmadas da Lumi reavaliam na hora os
  marcos de 80%/100% do mês corrente (antes só o job diário, sem agenda ativa,
  detectava a virada); a falha do alerta nunca desfaz a despesa;
- autenticação: limite de 25 falhas de login por e-mail em 15 minutos,
  independente do IP, contra adivinhação de senha com rotação de endereços; o
  limite vale também para e-mails inexistentes e não revela contas;
- produção: `/docs`, `/redoc` e `/openapi.json` desligados quando
  `APP_ENV=production` ou `VERCEL_ENV=production`;
- Lumi: provider padrão passa a ser Groq; OpenAI só com `LUMI_PROVIDER=openai`;
- CI: `.github/workflows/ci.yml` (gratuito, repositório público) roda testes,
  typecheck e build do frontend, a suíte backend completa em modo de numéricos
  PostgreSQL, `alembic check` e um job com PostgreSQL 16 real (serviço
  descartável) para o núcleo financeiro, isolamento, autenticação e
  concorrência; `tests/db_support.py` aceita `NIVRA_TEST_POSTGRES_URL` somente
  para host local e banco `nivra_ci*`;
- release: `scripts/release_preflight.py` (somente leitura) informa revisão
  atual, migrations pendentes e linhas legadas de `limites` que fariam a
  migration de orçamentos abortar, sem expor valores;
- isolamento de bancos: com `PRODUCTION_DATABASE_FINGERPRINT` definido, Preview
  e Development recusam conectar (inclusive para migrations) no banco de
  Production;
- idempotência: chave de transferência e de aporte/retirada de meta é reaproveitada
  na mesma tentativa (antes metas geravam chave nova a cada envio) e funciona
  fora de contexto seguro (HTTP em IP de rede local);
- datas: formulários usam a data local do usuário (`todayISO()`) em vez da
  data UTC, que das 21h à meia-noite de Brasília já era o dia seguinte e
  tornava despesas da noite "futuras";
- interface: erros 422 do Pydantic exibidos em português (antes vazava texto em
  inglês, como no cadastro com e-mail inválido); marca do menu lateral voltou a
  quebrar nome e slogan em linhas separadas;
- testes: modo `NIVRA_TEST_POSTGRES_NUMERIC=1` faz o SQLite devolver `Decimal`
  como o psycopg, revelando misturas `Decimal`/`float` que só quebrariam no
  Neon; `NIVRA_TEST_DB_PATH` permite suítes paralelas; corrigido teste de
  concorrência que deixava um mock instalado por aplicar `patch` em threads.

### Added

- contexto estruturado da Lumi com saldo consolidado atual e saldos por conta,
  reutilizando a mesma fonte de verdade de Contas/Dashboard e distinguindo saldo
  zero, ausência de contas e ausência de movimentações;
- testes determinísticos do saldo manual, Open Finance, múltiplas contas,
  transferência interna, isolamento entre usuários e regressão do Gate Internal;
- emissão `INFO` explícita de `lumi_event` no runtime, com allowlist de dimensões
  operacionais para impedir conteúdo financeiro ou identidade nos logs;
- classificação de saudações sociais por tokens seguros, evitando tool calling
  financeiro indevido sem liberar perguntas financeiras iniciadas por saudação;

- trava pública server-side `LUMI_PUBLIC_ENABLED=false` por padrão; a página
  Lumi permanece “Em breve” e os endpoints de conversa/ação não acionam o
  provider enquanto a liberação pública não for autorizada;
- preparação do rollout P6.5A: revisão da cadeia Alembic, baseline da versão
  pública e snapshot de recuperação no Neon principal; schema de produção ainda
  não alterado;
- indicador Alpha acessível no shell desktop/mobile e aviso de estágio da Lumi,
  preservando o aviso específico do Open Finance Sandbox.

- P6.5: execução determinística de uma receita ou despesa após confirmação HTTP
  explícita, protegida por sessão, CSRF, ownership e revalidação do payload;
- flag independente `LUMI_ACTION_EXECUTION_ENABLED=false` por padrão, com
  inelegibilidade das propostas anteriores ao rollout;
- migration `b5c7d9e1f203` para estado `executed`, vínculo da transação e
  idempotência, com criação e registro em um único commit;
- revisão do card da Lumi para mostrar o resultado da execução e acesso ao
  histórico financeiro após sucesso.

- fundação de propostas de ação da Lumi para receitas e despesas, com schemas
  fechados, valores decimais e resolução de conta/categoria restrita ao usuário
  autenticado;
- confirmação server-side temporária com token opaco armazenado somente como
  hash, expiração, cancelamento idempotente e transição atômica contra replay;
- endpoints de confirmação e cancelamento protegidos por sessão, CSRF,
  ownership e rate limit próprio; na P6.4 não havia mutação financeira;
- card responsivo de proposta da Lumi e feature flag
  `LUMI_ACTION_PROPOSALS_ENABLED=false` por padrão;
- migration `e9a2d6c3b4f1` para `lumi_action_confirmations`, sem prompts,
  histórico ou reasoning persistidos.

- provider Groq alternativo para a Lumi, selecionado explicitamente por
  `LUMI_PROVIDER` e sem fallback automático para OpenAI;
- factory central de providers e adaptador para local function calling da Groq,
  mantendo somente `get_financial_context` como tool permitida;
- tratamento sanitizado de rate limit e autenticação do provider, com métricas
  de provider adicionadas aos logs técnicos da Lumi;
- contexto conversacional efêmero da Lumi com até três turnos completos,
  limitado a seis mensagens e 12.000 caracteres, descartado ao recarregar;
- validação no backend de papéis, alternância, tamanho e completude do histórico,
  mantendo a identidade da sessão e uma nova consulta às tools para perguntas
  financeiras atuais;
- interface de conversa responsiva da Lumi na rota protegida `/lumi`, acessível
  pela sidebar desktop e pelo menu mobile “Mais”;
- estado inicial com sugestões, histórico visual somente em memória, composer
  acessível, processamento, retry manual e indicação de modo somente leitura;
- tratamento amigável de sessão, CSRF, rate limit com `Retry-After`, provider,
  timeout e conexão, sem expor detalhes internos;
- renderização das respostas como texto seguro, cancelamento no desmonte e
  bloqueio síncrono de envios duplicados;
- endpoint autenticado `POST /api/lumi/message` para a primeira orquestração
  stateless e somente leitura da Lumi;
- abstração `LLMProvider` e implementação OpenAI Responses API carregada sob
  demanda, com `store=false`, timeout e limite de saída configuráveis;
- tool calling sequencial e limitado, expondo somente
  `get_financial_context` por JSON Schema estrito e allowlist do backend;
- exigência determinística de tool para mensagens não triviais, impedindo que
  perguntas financeiras sejam respondidas sem consultar a fonte autorizada;
- instruções de sistema versionadas, proteção contra prompt injection,
  `safety_identifier` opaco e serialização controlada de valores financeiros;
- rate limit persistente próprio da Lumi e métricas sanitizadas de tokens,
  duração, modelo, sucesso e número de tools;
- testes offline com provider falso para autenticação, CSRF, isolamento,
  read-only, erros do provider, loops, argumentos inválidos e prompt injection;
- detecção determinística de despesas recorrentes com amostra mínima, frequências de calendário, confiança e previsão conservadora da próxima ocorrência;
- normalização centralizada de descrições financeiras, tolerância controlada de valores e detecção de aumento relevante em recorrências;
- análise robusta de gastos fora do padrão com baseline histórica global e por categoria, mediana, MAD e explicação do critério;
- contexto da futura Lumi ampliado com recorrências, próximas cobranças estimadas, mudanças de valor e anomalias, sempre identificadas como inferências determinísticas;
- blocos responsivos de recorrências e gastos fora do padrão no Dashboard, com loading, vazio e falha isolada;
- testes para frequências, calendário, valores, parcelamentos, cartões, Open Finance, movimentos neutros, anomalias e isolamento multiusuário;
- tendência financeira determinística de seis meses, comparando meses completos ou períodos equivalentes até o mesmo dia;
- ranking das maiores despesas com participação no total, incluindo movimentações manuais, bancárias e compras no cartão sem duplicação econômica;
- alerta de crescimento contínuo dos gastos baseado em três períodos mensais equivalentes;
- contexto financeiro consolidado e ferramenta somente leitura `get_financial_context` para preparar a futura Lumi sem acesso a SQL;
- blocos responsivos de tendência recente e maiores gastos no Dashboard.

- projeção mensal conservadora que separa valores realizados, compromissos futuros conhecidos e resultado projetado;
- comprometimento individual e agregado dos cartões ativos, com limite disponível e próxima fatura pendente;
- alertas determinísticos para projeção negativa, limite elevado ou crítico, concentração entre cartões e fatura próxima do vencimento;
- cartões compactos de projeção e comprometimento no Dashboard, com estados responsivos, vazio, carregamento e falha isolada;
- testes de projeção, datas de fechamento, parcelas futuras, cartões, faturas, conciliação, Open Finance e isolamento multiusuário;
- endpoint autenticado de insights com comparação entre períodos, categorias de receita/despesa e gastos incomuns;
- área “Sua atenção” alimentada por regras determinísticas para resultado negativo, aumento de gastos, concentração por categoria e economia positiva;
- catálogo inicial de ferramentas da Lumi com execução restrita a services e identidade obtida pela sessão;
- testes de cálculo, cartões, período efetivo, autenticação, isolamento e bloqueio de ferramentas não permitidas da Lumi;
- acesso à saída da conta pelo menu mobile “Mais”, reutilizando o mesmo contexto de autenticação do desktop;
- guia para a renomeação manual e segura do repositório GitHub e do projeto Vercel;
- sessões server-side persistidas no PostgreSQL com expiração;
- cookie de sessão HTTP-only, SameSite Lax e Secure em produção;
- endpoint `/api/auth/me` para restaurar a sessão;
- proteção CSRF em login, cadastro, logout e operações financeiras de escrita;
- migration Alembic para a tabela `sessoes`;
- testes de revogação, expiração, CORS, CSRF, falsificação de usuário e isolamento multiusuário.
- verificação de e-mail e reenvio com tokens de uso único;
- recuperação e alteração de senha;
- telas de recuperação, redefinição e segurança da conta;
- migration para tokens de conta, estado de verificação e eventos de limite;
- rate limiting persistente nas operações sensíveis de autenticação;
- testes de expiração, reutilização de token, enumeração de conta e IDOR/BOLA.
- persistência das conexões Pluggy Sandbox com validação server-side do Item;
- tabelas preparatórias para contas externas, transações bancárias e eventos de sincronização;
- listagem isolada das conexões bancárias e restauração do estado após novo login;
- proteção idempotente contra callbacks repetidos e reivindicação de Item por outro usuário.
- ativação da persistência Open Finance Sandbox no Neon e publicação do fluxo na Vercel.
- categorias padrão por usuário com chaves internas estáveis e proteção contra exclusão;
- sincronização manual de contas, saldos e transações da Pluggy com paginação por cursor;
- atualização idempotente de registros externos e remoção de dados que deixaram de existir no snapshot completo;
- histórico de sucesso e falha das sincronizações, com última execução exibida na página de Contas.
- ativação das Etapas 2C/2D em produção, com 2 contas e 41 transações Sandbox importadas e re-sync validado sem duplicação.
- vínculo de contas bancárias externas com contas Nivra existentes;
- criação atômica de uma conta Nivra a partir de uma conta bancária sincronizada;
- saldo bancário como fonte do saldo atual para contas vinculadas, com origem e horário da sincronização;
- proteção de unicidade para impedir que duas contas externas usem a mesma conta Nivra.
- histórico unificado de lançamentos manuais e bancários sem copiar os registros externos;
- categorização bancária por chave interna estável, com fallback seguro para `Outros`;
- conciliação básica de possíveis duplicações, com confirmação, rejeição e preservação dos registros de origem;
- proteção de unicidade para impedir que um lançamento manual seja conciliado com mais de uma transação bancária.
- endpoint autenticado para webhooks Pluggy e caixa de entrada persistente por `eventId`;
- processamento de `item/updated`, `item/error`, `item/deleted` e eventos de criação, atualização e exclusão de transações;
- retentativa segura de eventos com falha, reivindicação atômica contra concorrência, deduplicação e logs estruturados sem payload financeiro;
- utilitário para cadastrar ou atualizar o webhook com header secreto na API da Pluggy.
- experiência Open Finance na página de Contas, com estado vazio, conexões, status legíveis, última atualização e feedback de sincronização;
- modal responsivo para vincular uma conta externa a uma conta Nivra existente ou criar uma nova conta sincronizada;
- indicação discreta de banco conectado e saldo atualizado pelo banco nas contas Nivra;
- apresentação somente para consulta de cartões externos enquanto a integração com cartões não estiver disponível.
- guia curto de demonstração Open Finance dentro de Contas, com etapas de conexão, sincronização, vínculo e histórico;
- credenciais fictícias oficiais do Pluggy Bank exibidas de forma expansível, com aviso para nunca usar dados bancários reais;
- guia público de teste Sandbox, checklist de regressão e modelo seguro de relato de bug;
- orientações de primeiro uso sem dados no Dashboard, Contas e Transações.
- motor determinístico de conciliação com janela de dois dias, normalização de descrições e níveis de confiança;
- histórico persistente de sugestões, confirmações, rejeições e reaberturas de correspondências;
- revisão de casos ambíguos e confirmação em lote restrita a correspondências únicas de alta confiança;
- filtros de origem para movimentações manuais, bancárias e conciliadas;
- arquivamento de transações bancárias removidas sem excluir o lançamento manual correspondente.
- publicação da conciliação avançada no Sandbox, com smoke test autenticado e validação responsiva em produção.
- fundação de parcelamentos com entidade própria, parcelas financeiras vinculadas e API autenticada para criação, consulta, listagem e exclusão do grupo;
- divisão monetária exata em centavos e calendário mensal previsível para dias inexistentes no mês de destino;
- migration Alembic com integridade por usuário, numeração única das parcelas e compatibilidade com transações já existentes;
- testes de atomicidade, ownership, datas, valores, API e regressão das transações normais.
- criação de despesas e receitas parceladas dentro do formulário normal de movimentações;
- painel compacto de parcelamentos, detalhe de todas as parcelas e identificação `X/Y` no histórico;
- edição atômica de descrição, categoria e conta do grupo e exclusão integral com confirmação explícita;
- progresso baseado em datas, claramente separado de qualquer estado de pagamento.

### Changed

- rollout de Production da Lumi ajustado para `internal`, restrito a uma única
  conta resolvida server-side, com propostas e execução habilitadas sob
  confirmação explícita; o Gate Testers externo foi adiado por decisão de
  produto e o rollout público permanece não iniciado;
- a árvore local passou por gate de regressão antes do próximo commit, com
  suíte Python completa, build React/TypeScript, compilação Python e validação
  Alembic em banco descartável aprovados;
- a navegação da Lumi passou de `/assistant` para `/lumi`, mantendo redirect de
  compatibilidade para a rota anterior;
- o client HTTP agora preserva status e `Retry-After` em erros tipados para que
  a interface trate falhas sem interpretar mensagens técnicas;
- o catálogo da Lumi passou a separar tools internas das tools efetivamente
  expostas ao modelo; a P6.1 disponibiliza somente `get_financial_context`;
- o teste de parcelas futuras usa uma margem temporal estável para não depender
  da virada de data entre o fuso local e `CURRENT_DATE` do banco;
- `GET /api/insights` preserva o contrato anterior e acrescenta recorrências tipadas e anomalias explicáveis;
- a detecção de anomalias usa somente movimentações anteriores à despesa analisada, evitando comparar o gasto consigo mesmo;
- consultas bancárias do histórico unificado agora recebem a janela solicitada, evitando carregar dados externos fora do período;
- o motor de insights passou a consultar o histórico da tendência em uma única leitura consolidada de seis meses;
- o contrato de `GET /api/insights` passou a incluir `largest_expenses` e `monthly_trend`, preservando os campos existentes;

- o contrato de `GET /api/insights` passou a incluir projeção mensal e comprometimento dos cartões, mantendo compatibilidade com os campos da P5.1;
- alertas de vencimento consultam a próxima fatura realmente pendente, separada do ciclo atual exibido pelo cartão;
- o Dashboard consulta o mês completo para projeção, mantendo o realizado limitado ao dia atual pelo backend;
- o Dashboard passou a carregar múltiplos insights do backend e mantém saldo, contas e transações utilizáveis quando a análise automática falha;
- a comparação mensal limita o período atual ao dia presente e usa o intervalo equivalente do mês anterior;
- parcelamentos receberam uma rota própria, acessível diretamente pela sidebar desktop e pelo menu mobile "Mais";
- a navegação inferior mobile prioriza Início, Histórico, criação rápida e Contas, mantendo os demais recursos no menu "Mais";
- modais financeiros ocupam a tela no celular, respeitam safe areas e oferecem uma ação explícita de retorno;
- o histórico deixou de focar e deslocar automaticamente para o formulário; o foco rápido permanece no atalho central `+`;
- o Gate Técnico da Prioridade 2 foi aprovado após 102 testes, build, migrations, verificação do Neon e validação dos fluxos Sandbox em produção; replay externo do mesmo `eventId` e testes independentes permanecem pendentes;
- metadados públicos da API padronizados com a identidade Nivra;
- roadmap do Open Finance reorganizado para integrar contas, saldos e histórico ao núcleo antes dos webhooks;
- todas as APIs protegidas passam a obter o usuário da sessão no backend;
- o frontend deixou de armazenar a identidade autenticada no `localStorage` e de enviar `usuario_id`.
- a confirmação visual do Pluggy Connect agora ocorre somente depois que o backend valida e persiste a conexão.
- dados bancários sincronizados permanecem em tabelas próprias e são combinados com lançamentos manuais na camada de consulta;
- contas manuais preservam seu cálculo de saldo; contas bancárias vinculadas passam a exibir o saldo informado pelo provider.
- o dashboard considera receitas e despesas das contas bancárias vinculadas, ignora duplicações confirmadas e mantém transferências internas neutras.
- alterações bancárias recebidas por webhook atualizam somente os registros indicados; mudanças financeiras relevantes desfazem conciliações antigas para nova revisão.
- o histórico e o dashboard mantêm uma única representação econômica após a conciliação, preservando os registros manual e bancário para auditoria;
- rejeições permanecem válidas em sincronizações comuns, enquanto mudanças econômicas do banco reabrem a decisão.
- transações pertencentes a parcelamentos informam plano, número e total de parcelas e não podem ser alteradas ou excluídas isoladamente.
- parcelas futuras permanecem visíveis no histórico, mas não afetam saldo, entradas, gastos ou economia antes da respectiva data.

### Security

- identidade e permissões da Lumi são definidas exclusivamente pela sessão e
  pelo backend; `usuario_id`, tools e parâmetros arbitrários do cliente são
  rejeitados;
- ausência ou falha da configuração OpenAI afeta somente o endpoint da Lumi e
  não impede a inicialização das demais áreas da Nivra;
- o banco armazena somente hashes dos tokens de sessão;
- logout revoga a sessão no servidor;
- CORS aceita origens locais exatas e origens adicionais configuradas explicitamente.
- troca e recuperação de senha revogam sessões anteriores;
- tokens de conta são persistidos exclusivamente como hashes e não aparecem na URL HTTP;
- respostas de recuperação não confirmam se um e-mail existe.
- `itemId` recebido do frontend é validado diretamente na Pluggy e vinculado ao usuário da sessão por `clientUserId`.
- webhooks usam segredo de no mínimo 32 caracteres comparado em tempo constante, sem sessão, CSRF ou exposição ao frontend.

### Planned

- integração de parcelamentos com cartões/faturas e recorrências pessoais;
- orçamentos e metas financeiras;
- smoke real e multi-turn do provider da Lumi, memória persistente e ações
  financeiras com confirmação em etapas futuras;
- notificações internas, resumos e WhatsApp.

## [0.1.0-alpha.1] - 2026-09-11

> Release notes preparadas para revisão. A tag e a GitHub Release ainda não foram publicadas.

### Added

- interface React e TypeScript com rotas, componentes reutilizáveis e layout responsivo;
- temas claro e escuro;
- backend FastAPI organizado em routers, schemas, services e repositories;
- dashboard com saldo, entradas, gastos e movimentações recentes;
- contas financeiras, saldo calculado e conta principal;
- receitas, despesas e transferências neutras no resumo financeiro;
- categorias, histórico unificado, busca, filtros, criação, edição e exclusão;
- cartões, compras, ciclos de fatura, histórico e pagamento integral;
- PostgreSQL persistente no Neon por SQLAlchemy Core e Psycopg;
- migrations versionadas com Alembic;
- importador seguro e auditável para o SQLite legado;
- configuração integrada de frontend e API para deploy na Vercel;
- testes de regras financeiras, endpoints e isolamento lógico entre usuários.

### Changed

- PostgreSQL substituiu o SQLite como armazenamento oficial da aplicação;
- a identidade pública do produto passou a ser Nivra.

### Security

- credenciais de banco permanecem exclusivamente no backend e em variáveis de ambiente;
- a autenticação atual continua temporária e ainda não é adequada para armazenar dados financeiros críticos.

[Unreleased]: https://github.com/joaordantas/Nivra/compare/v0.1.0-alpha.1...HEAD
[0.1.0-alpha.1]: https://github.com/joaordantas/Nivra/releases/tag/v0.1.0-alpha.1
