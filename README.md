# Synch Search

Plataforma de prospecção da Synch: encontra comércios locais que precisam de site e os ordena pela **propensão de fechar compra**.

## Rodar

```bash
npm install
npm run dev        # API em :3000 + interface em http://localhost:5173 (também acessível na rede local)
```

Produção (um processo só, serve a interface compilada):

```bash
npm run build
npm start          # http://localhost:3000  (porta: SYNCH_PORT)
```

Testes: `npm test` (modelo de nota, conversas, login e contas, não contatar, travas de envio, agenda, A/B, cadência, proposta, Raio-X e relatório).

Os dados ficam em `data/synch.db` (SQLite). Para começar do zero, apague esse arquivo. Com a base do Brasil inteiro importada, ele ocupa alguns GB.

Uso dos dados: a base CNPJ é pública e serve para prospecção B2B. Respeite quem pedir para não ser contatado: marque o lead como *Descartado*.

## White label (marca de cada cliente)

Cada conta é um cliente com a própria identidade visual. No menu e na tela de login aparece o **logo do cliente** e, embaixo, **"by Synch Search"**, que é a assinatura da plataforma.

Onde configurar: *Configurações → Identidade visual*, com prévia ao vivo. Só o admin altera.

| Item | Opções |
|---|---|
| Nome do cliente | Aparece no menu, nas mensagens de abordagem, no Raio-X, no relatório mensal e na proposta |
| Logo | PNG, JPG, WebP ou SVG, até 400 KB. Vira também o ícone da aba do navegador |
| Tema | Escuro ou claro |
| Cor principal | Qualquer cor (botões, seleção, destaques). O texto sobre ela fica preto ou branco sozinho, pelo contraste, e o editor avisa se a cor some no fundo |
| Fonte | Fira Sans (padrão) ou Inter, que vêm junto com o sistema, ou 9 fontes do Google Fonts (precisam de internet; sem ela, cai na Fira Sans). Com a fonte padrão, títulos e números usam Bitter |
| Cantos | Retos, padrão ou arredondados |

As cores de temperatura (quente, morno, frio), de ganho e perda e do WhatsApp **não mudam** por cliente: elas são a linguagem do produto.

**Link de login por cliente:** `https://seu-endereco/?c=endereco-do-cliente`. Quem abre por esse link já vê a tela de login com a marca do cliente, e o navegador lembra o cliente nas próximas visitas. O endereço de cada cliente é editável em *Administração*.

**Nome da plataforma** (o que vem depois do "by"): em *Administração → Nome da plataforma*.

## Modo agência de marketing

Em **Configurações → O que esta conta vende**, cada conta escolhe entre *Agência de marketing* (padrão) e *Sites, automações e sistemas*. O modo muda a abordagem, o roteiro de ligação, as objeções, o texto padrão da IA e a proposta.

- **Auditoria de marketing**: ao auditar o site, o app detecta Pixel do Meta, Google Analytics 4, Tag Manager, conversão do Google Ads, TikTok, Clarity e Hotjar. Com a chave do Google, busca também o **Perfil do Google** (fotos, horário, descrição, telefone, site, avaliações) e as **avaliações negativas recentes**.
- **Busca por cidade, estado ou Brasil inteiro** (Prospectar → Onde): cidade usa CNPJ, OpenStreetMap e Google com raio; estado e Brasil usam a base nacional de CNPJ (importe os estados em Configurações). Cada busca regional traz até 3.000 empresas que ainda não estão no sistema, começando pelas com celular, sem MEI e com mais capital social; rodando de novo (ou numa busca automática), vêm as próximas.
- **Buscas automáticas** (Prospectar): repita uma busca todo dia, a cada 3 dias ou toda semana. O sistema roda sozinho entre 7h e 20h, uma por vez, e as empresas novas entram na Fila de hoje com aviso em Alertas.
- **Pronto para tráfego pago**: o app verifica se o site tem botão de WhatsApp, formulário e telefone clicável (sem isso, o anúncio não vira contato), se o site leva ao Instagram da empresa, e marca quem **tem porte para investir em anúncio** (ticket alto, capital social, empresa de porte ou muitas avaliações, com 3+ anos ou estrada no Google). MEI recente de ticket baixo perde pontos.
- **Posição no Google Maps**: pesquisa o termo que um cliente usaria ("dentista em Barra, Salvador"), acha o lead entre os 20 primeiros e lista os 3 concorrentes à frente. Esses sinais entram na nota do lead (sem medição, sem Maps fora do top 3, perfil incompleto, avaliação negativa) e viram o gancho da primeira mensagem.
- **Raio-X digital** (`/r/<token>`): página com a marca da agência, nota de presença de 0 a 100, o que foi medido, tabela de concorrentes e as 3 maiores oportunidades. Entra como variante **D** do teste A/B. Quando o lead abre o link, o vendedor recebe um alerta e um aviso no WhatsApp pessoal.
- **Cases**: resultados reais cadastrados por segmento. A IA cita o case do segmento mais próximo sem mudar números; sem cases, não cita cliente nem resultado.
- **Relatório mensal** (`/relatorio/<token>`): para clientes ganhos, o app tira uma medição ao marcar "ganho" e depois uma por mês (site, medição, Perfil, nota, avaliações, posição no Maps). A página mostra a evolução e o que melhorou. Se o cliente piorar (cair 2 posições no Maps, perder nota, avaliação negativa nova, site fora do ar), aparece o alerta **cliente piorou**.

Limites honestos: a API do Google não informa se o dono respondeu as avaliações; a biblioteca de anúncios da Meta no Brasil só cobre anúncios políticos, então "está anunciando?" não é medido; atividade do Instagram não é lida. Para os links abrirem no celular do lead, informe o endereço público em Configurações.

## Dados na nuvem (Render grátis, sem disco)

Sem disco persistente, o servidor apaga a pasta de dados a cada reinício. Com as variáveis abaixo, o sistema guarda uma cópia compactada no **Supabase Storage** (plano grátis): a cada 2 minutos e ao desligar, envia contas, logins e senhas, sessões, marcas, leads, conversas, reuniões e as sessões do WhatsApp; ao ligar numa máquina vazia, baixa tudo antes de abrir os bancos. A base CNPJ fica de fora.

| Variável | Valor |
|---|---|
| `SUPABASE_URL` | URL do projeto (Project Settings → API), ex.: `https://abcd.supabase.co` |
| `SUPABASE_SERVICE_KEY` | chave secreta `service_role` (nunca a `anon`) |
| `SUPABASE_BUCKET` | opcional, padrão `synch-dados` (o sistema cria o bucket privado) |

Se a nuvem estiver configurada mas não responder na partida, o sistema não sobe vazio, para não sobrescrever a cópia boa. O menu mostra "Dados salvos na nuvem" com a hora do último envio.

## Subir no Render

O banco de dados é **SQLite**, em arquivos dentro da pasta de dados (contas, logins, leads, conversas, sessões do WhatsApp e a base CNPJ). No Render, essa pasta precisa ficar num **disco persistente**; sem ele, tudo se apaga a cada deploy ou reinício.

1. Suba o projeto para um repositório no GitHub (sem a pasta `data` e sem `node_modules`).
2. No Render: **New → Blueprint** e escolha o repositório. O arquivo `render.yaml` já cria o serviço com:
   - plano **Starter** (o grátis não aceita disco e dorme depois de 15 minutos sem uso, o que derruba o WhatsApp e os envios automáticos);
   - disco montado em `/var/data` e a variável `SYNCH_DATA=/var/data`;
   - build `npm install --include=dev && npm run build`, start `npm start` e verificação de saúde em `/healthz`.
3. No primeiro deploy, abra **Logs**: os usuários e senhas iniciais aparecem ali (e ficam em `/var/data/primeiro-acesso.txt`).
4. O endereço público (`https://<nome>.onrender.com`) é usado sozinho nos links do Raio-X, do relatório e da agenda. Se usar domínio próprio, informe em Configurações → Endereço público.

**Levar os dados do seu computador:** pare o sistema e envie o conteúdo da sua pasta `data` para `/var/data` (Render → Shell, ou `scp` pelo SSH do Render). Faça isso antes de usar o sistema no Render, para não misturar.

**Cópias de segurança:** todo dia o sistema salva uma cópia dos bancos das contas e dos logins em `/var/data/backups/AAAA-MM-DD`, guardadas por 7 dias (a base CNPJ fica de fora: é grande e dá para importar de novo). O Render também tira uma foto diária do disco.

**Limites:** com disco, o serviço roda em uma instância só, e cada deploy tem alguns segundos fora do ar. A importação da base CNPJ precisa do comando `unzip` no servidor e de espaço em disco (veja o `sizeGB` no `render.yaml`).

## Logins e contas

O app tem **contas separadas**: cada conta tem os próprios leads, buscas, conversas, configurações e **o próprio número de WhatsApp**. A base CNPJ da Receita é baixada uma vez só e serve a todas.

- **Admin**: vê e configura todas as contas (seletor de conta no canto inferior esquerdo), cria logins, cadastra as chaves do Google e do Gemini, define agenda, follow-up e limites de envio.
- **Vendedor**: entra só na conta dele. Prospecta, conversa, conecta o WhatsApp da conta e escolhe o número que recebe os avisos da IA.

**Primeiro uso:** ao subir pela primeira vez, o servidor cria **3 contas, 1 admin e 3 vendedores** (um por conta) com senhas aleatórias. Elas aparecem no terminal e ficam em `data/primeiro-acesso.txt`. **Anote e apague o arquivo.** Cada pessoa troca a senha no primeiro login. Para definir a senha inicial do admin: `SYNCH_ADMIN_PASSWORD=SuaSenha123 npm start`.

**Quem já usava a versão anterior:** os leads, conversas e a sessão do WhatsApp vão sozinhos para a **Conta 1**. As tabelas antigas ficam guardadas como `legacy_*` no `data/synch.db`, e nada é apagado.

Para conectar o WhatsApp de cada conta, entre na conta (o admin usa *Administração → Entrar nesta conta*) e leia o QR code em *Configurações → WhatsApp e IA* com o celular daquele número.

Agora há login com senha. Mesmo assim, para expor o app na internet use HTTPS (um proxy reverso como Caddy ou Nginx na frente).

## Novidades desta versão

| Recurso | Onde |
|---|---|
| **Áudio e imagem**: a IA transcreve os áudios e descreve as fotos que o cliente manda | Automático, com a chave do Gemini |
| **Agenda real**: a IA oferece horários livres e marca a reunião sozinha. Tem feed `.ics` para o Google Agenda e botão "Adicionar ao Google Agenda" | *Agenda* e Configurações → *Agenda de reuniões* |
| **Resumo para o vendedor + aviso no WhatsApp pessoal** quando a IA marca reunião ou precisa de alguém | Painel do lead e Configurações → *Avisos no seu WhatsApp pessoal* |
| **Follow-up automático** (D+2, D+4, D+7, editável), que para quando o cliente responde | Configurações → *Follow-up automático* |
| **Teste A/B** das mensagens de abertura (A, B e D com o Raio-X): o app usa mais a que gera mais resposta | Painel do lead e *Resultados* |
| **Lista de não contatar (LGPD)**: detecta "não me mande mais" e bloqueia o número em todas as contas | Automático, mais Configurações → *Lista de não contatar* |
| **Proteção do número**: janela de horário, limite por hora e por dia, intervalo mínimo e aquecimento de número novo | Configurações → *Proteção do número* |
| **Motivo de perda** estruturado (a IA também preenche) | Pipeline: ao soltar em *Perdido*, o app pede o motivo |
| **Proposta comercial** escrita pela IA a partir da conversa, editável, para imprimir em PDF | Painel do lead → *Gerar proposta* |
| **Pós-venda**: ao marcar *Ganho*, o app cria tarefas de satisfação (D+7), indicação (D+30) e próximo produto (D+60) | Fila de hoje e painel do lead |
| **Alertas de momento de compra**: CNPJs novos nas suas cidades e segmentos, site que caiu, domínio vencendo, site lento | *Alertas* (verificação diária automática) |
| **PageSpeed do Google** na auditoria, que vira sinal da nota e gancho da mensagem | Botão de verificar no lead e na varredura diária |
| **Modelo aprende mais cedo**: reunião e proposta contam meio ponto, e quem nunca respondeu em 14 dias conta um quarto | *Como pontuamos* |
| **Painel de resultados**: funil, conversão por segmento, dor e vendedor, A/B, IA x humano, motivos de perda e receita | *Resultados* |
| **Buscar parecidos**: perfil de quem fecha, com busca pronta em outra cidade | *Resultados* |
| **Rota de visitas** no Google Maps pelos leads quentes com localização | Fila de hoje e Prospectar |

## Fontes de dados

| Fonte | Custo | O que traz |
|---|---|---|
| **Base nacional de CNPJ (Receita Federal)** | grátis | **Todas** as empresas ativas do Brasil nos segmentos, com telefone, e-mail, data de abertura, porte (MEI/ME/EPP) e capital social. Cobre qualquer cidade. |
| Google Places API (New) | chave própria, com cota gratuita mensal | nota, número de avaliações, fotos e o site informado no Google. Até 60 resultados por termo. |
| OpenStreetMap (Overpass) | grátis, sem chave | complemento: site, Instagram e localização no mapa. Os servidores públicos às vezes ficam lotados. |

**Importe a base CNPJ antes de tudo** em *Configurações → Base nacional de empresas*. Escolha os estados ou o Brasil inteiro. O download é de cerca de 7 GB, porque a Receita não separa os arquivos por estado, e leva uns 30 a 60 minutos. O app lê os arquivos direto do zip e guarda só os estabelecimentos **ativos** dos CNAEs dos segmentos. Depois disso, as buscas consultam a base local. A Receita publica uma base nova todo mês, e a tela avisa quando houver atualização. É preciso ter o comando `unzip` instalado.

Como o site é descoberto para empresas que vêm da base CNPJ:
- **E-mail com domínio próprio** (ex.: `contato@clinicax.com.br`): o app visita `clinicax.com.br`. Se não abrir nada, a dor é **"Domínio sem site"**: a empresa já paga pelo domínio, mas não tem site.
- **E-mail gratuito** (Gmail, Hotmail…) e nenhum site: a dor é **"Sem site encontrado"**. É mais fraca que o "Sem site" confirmado pelo Google.
- **E-mail ou telefone do contador:** domínios e telefones que aparecem em 3 ou mais empresas diferentes, ou e-mails com "contab", "escritório" etc. no nome, são tratados como do contador e não da empresa.

Com a chave do Google cadastrada, cada busca soma os dados das três fontes. Para usar um Overpass próprio: `SYNCH_OSM_ENDPOINTS=https://meu-overpass/api/interpreter`.

## Como a nota é calculada

Cada estabelecimento passa por uma **auditoria de presença digital**. O servidor visita o site informado e verifica:

- se o site está fora do ar (domínio expirado, erro, página de "em construção");
- se o link leva só para Instagram, Linktree ou WhatsApp;
- se é um marketplace (iFood, Doctoralia…) ou um `business.site` (desativado pelo Google em 2024);
- se tem HTTPS e se abre bem no celular;
- o ano no rodapé, se é lento e se foi feito em construtor gratuito.

Depois, uma regressão logística soma sinais de cinco grupos:

1. **Necessidade**: sem site, site quebrado, só rede social, site fraco.
2. **Capacidade**: volume de avaliações, nota, nicho de ticket alto, faixa de preço.
3. **Intenção**: o dono cuida do perfil do Google (fotos, horário) ou já investe em Instagram.
4. **Alcance**: tem celular para WhatsApp. Sem telefone, a nota cai bastante.
5. **Contexto**: % de concorrentes do mesmo nicho que já têm site, num raio de 2 km ou no mesmo bairro. Franquias e redes saem da lista.

Na base CNPJ entram também:
- **empresa nova**: menos de 1 ano de CNPJ aberto pesa muito a favor, porque é quem mais precisa aparecer;
- **porte e capital social**: EPP ou maior, ou capital de R$ 100 mil ou mais, pesam a favor;
- **MEI** pesa um pouco contra (ticket menor);
- **e-mail gratuito** sem site pesa a favor.

A nota vai de 0 a 100. **Quente** é 70 ou mais, **morno** vai de 45 a 69 e **frio** fica abaixo de 45. O painel de cada lead mostra quantos pontos cada sinal somou ou tirou, e esses pontos fecham exatamente na nota. Sinais que não foram medidos (por exemplo, avaliações sem o Google) entram no ponto de partida como valor médio. Eles nunca aparecem como argumento.

**O modelo aprende com o time.** Quando houver pelo menos 6 leads marcados como *Ganho* ou *Perdido* (mínimo de 2 de cada), os pesos são reajustados com esse histórico. O ajuste é regularizado para não se afastar demais dos pesos iniciais. A partir daí, a nota passa a ser uma probabilidade calibrada com os resultados reais da Synch. Veja e reajuste em **Como pontuamos**.

## Fluxo de trabalho

1. **Prospectar**: escolha segmentos (até 8), cidade, bairro e raio. Os leads aparecem pontuados conforme a auditoria avança.
2. **Painel do lead**: mostra por que a nota é essa, a presença digital, a mensagem de WhatsApp pronta (montada a partir da dor detectada), o roteiro de ligação, as objeções e o melhor horário.
3. **Fila de hoje**: os retornos combinados e os leads quentes e mornos com telefone, limitados à capacidade diária de cada vendedor.
4. **Pipeline**: arraste os cartões de Contatado até Ganho ou Perdido. Cada resultado alimenta o modelo.

Cada pessoa entra com o próprio login e só vê a conta dela (o admin vê todas).

## WhatsApp + IA

1. **Configurações → WhatsApp e IA** (em cada conta): clique em *Conectar WhatsApp* e leia o QR code em *Dispositivos conectados* no celular daquele número. A sessão fica salva em `data/accounts/<conta>/wa-auth` e reconecta sozinha toda vez que o servidor sobe.
2. Cole a chave grátis do Google Gemini, criada em [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) (ou defina `GEMINI_API_KEY`). O sistema escolhe sozinho o melhor modelo Gemini Flash liberado para a chave. O plano gratuito tem limite diário, e o Google pode usar as conversas para melhorar os produtos dele.
3. Edite *O que a IA sabe sobre a Synch*: serviços, preços, prazos e como agendar. Ela não inventa o que não estiver ali.
4. No painel de um lead, mande a abordagem com **Enviar agora** e ligue **IA responde**. Enquanto o servidor estiver rodando, ela responde o cliente (espera ~9 s para juntar mensagens seguidas e simula digitação).

Regras de segurança: só conversas de leads abordados são lidas (o resto do WhatsApp é ignorado); quando o cliente aceita reunião, pede uma pessoa ou insiste no preço, a IA avisa o vendedor e continua atendendo; se você responde pelo celular ou pelo app, ela lê o que você escreveu e segue a mesma linha. Ela só pausa quando o cliente diz que não tem interesse, depois de 25 mensagens no dia, ou quando você desliga o interruptor. Usa o pareamento do WhatsApp Web (biblioteca Baileys), não a API oficial da Meta: evite disparos em massa para o número não ser bloqueado.

## Estrutura

```
server/            API Express + SQLite (node:sqlite)
  auth.js          login, sessões, contas e usuários
  tenant.js        qual conta está ativa em cada requisição/mensagem
  db.js            banco global (CNPJ, usuários) + um banco por conta (data/accounts/<id>.db)
  guard.js         travas de envio do WhatsApp (horário, limites, aquecimento)
  dnc.js           lista de não contatar (LGPD)
  schedule.js      agenda, horários livres e feed .ics
  cadence.js       follow-up automático e tarefas de pós-venda
  variants.js      teste A/B das mensagens de abertura
  public.js        endereço público do app (links do Raio-X, relatório e agenda)
  proposal.js      proposta comercial para imprimir
  alerts.js        alertas de momento de compra (CNPJ novo, site caiu, domínio, PageSpeed)
  stats.js         painel de resultados e perfil de quem fecha
  sources/         OpenStreetMap (Overpass), Google Places, geocodificação (Nominatim)
  audit.js         auditoria do site de cada comércio
  scoring.js       modelo de propensão + aprendizado
  approach.js      mensagens e roteiros de abordagem
  jobs.js          execução das buscas com progresso ao vivo (SSE)
  niches.js        catálogo de 45 segmentos com nível de ticket
web/src/           interface React (Vite)
```
