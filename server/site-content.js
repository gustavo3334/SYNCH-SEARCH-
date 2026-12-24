import { NICHE_SITE } from './site-niches.js';

// Textos, serviços, paleta e busca de fotos de cada segmento, para os modelos de site.
// Regra: nada inventado sobre a empresa (preço, depoimento, número de clientes, prêmio).
// Os textos são genéricos do segmento; nome, bairro, cidade, nota e telefone vêm do lead.

const G = {
  food: {
    nav: "Cardápio", title: "Do nosso cardápio", about: "Aqui cada pedido é preparado na hora, com ingredientes escolhidos e aquele capricho que faz voltar.", features: [["Feito na hora", "Nada de comida parada: seu pedido sai fresquinho."], ["Ingredientes selecionados", "Qualidade que dá para sentir no sabor."], ["Pedido fácil", "Chame no WhatsApp e pronto."]], icon: 'food',
    kicker: 'Cardápio e pedidos',
    heads: ['Feito na hora, do jeito que você gosta.', 'Fome não espera.', 'Sabor de verdade, pertinho de você.'],
    sub: 'Peça pelo WhatsApp e receba quentinho, ou venha conhecer a casa.',
    services: [['Pedidos pelo WhatsApp', 'Mande sua mensagem e a gente prepara.'], ['Retirada no balcão', 'Peça antes e só passe para pegar.'], ['Delivery', 'Consulte a taxa e o tempo para o seu bairro.'], ['Encomendas', 'Para festas, eventos e reuniões.']],
    cta: 'Fazer pedido', cta2: 'Ver cardápio', palette: ['#1a0f0a', '#fff4e6', '#ff6a1a', '#ffc23d'], q: ['food restaurant', 'meal plate'],
  },
  health: {
    nav: "Tratamentos", title: "Como cuidamos de você", about: "Atendimento próximo, explicação clara de cada etapa e acompanhamento depois da consulta.", features: [["Atendimento humano", "Você é ouvido antes de qualquer procedimento."], ["Ambiente acolhedor", "Conforto do início ao fim."], ["Agenda flexível", "Horários que cabem na sua rotina."]], icon: 'health',
    kicker: 'Saúde e cuidado',
    heads: ['Cuidado de verdade, do primeiro contato ao retorno.', 'Sua saúde em boas mãos.', 'Atendimento humano, perto de você.'],
    sub: 'Agende sua avaliação pelo WhatsApp em poucos minutos.',
    services: [['Avaliação inicial', 'Uma conversa para entender o que você precisa.'], ['Acompanhamento', 'Retornos combinados para ver a evolução.'], ['Agendamento rápido', 'Marque pelo WhatsApp, sem fila no telefone.'], ['Localização fácil', 'Veja como chegar e onde estacionar.']],
    cta: 'Agendar avaliação', cta2: 'Conhecer a clínica', palette: ['#f3f8f7', '#0d2b2a', '#0f8c7e', '#7bd3c6'], q: ['clinic', 'healthcare'],
  },
  beauty: {
    nav: "Serviços", title: "Nossos serviços", about: "Um espaço pensado para você relaxar enquanto cuidamos de cada detalhe.", features: [["Hora marcada", "Seu horário é respeitado."], ["Cuidado nos detalhes", "Acabamento caprichado."], ["Ambiente confortável", "Para você se sentir em casa."]], icon: 'beauty',
    kicker: 'Beleza e autoestima',
    heads: ['Você merece se sentir incrível.', 'Seu momento de cuidar de você.', 'Beleza com hora marcada.'],
    sub: 'Escolha o serviço e reserve seu horário pelo WhatsApp.',
    services: [['Atendimento com hora marcada', 'Sem espera: seu horário é seu.'], ['Profissionais dedicados', 'Cuidado em cada detalhe.'], ['Produtos de qualidade', 'Resultado bonito e que dura.'], ['Pacotes e retornos', 'Combine a frequência ideal para você.']],
    cta: 'Reservar horário', cta2: 'Ver serviços', palette: ['#fff6f3', '#2b1420', '#e0457b', '#ffb199'], q: ['beauty salon', 'spa beauty'],
  },
  fitness: {
    nav: "Modalidades", title: "Treine do seu jeito", about: "Estrutura, orientação e um ambiente que motiva você a voltar amanhã.", features: [["Orientação", "Treino com acompanhamento."], ["Estrutura completa", "Equipamentos para cada objetivo."], ["Horários amplos", "Treine quando der."]], icon: 'fitness',
    kicker: 'Treino e evolução',
    heads: ['Seu próximo nível começa hoje.', 'Treine com quem entende.', 'Constância vence. A gente ajuda.'],
    sub: 'Agende uma aula experimental pelo WhatsApp.',
    services: [['Aula experimental', 'Conheça o espaço antes de decidir.'], ['Acompanhamento', 'Orientação para treinar com segurança.'], ['Horários flexíveis', 'Encaixe o treino na sua rotina.'], ['Planos', 'Consulte as opções pelo WhatsApp.']],
    cta: 'Agendar aula experimental', cta2: 'Ver planos', palette: ['#0b0d10', '#f2f5f7', '#c6ff3d', '#3df2ff'], q: ['gym fitness', 'workout'],
  },
  edu: {
    nav: "Cursos", title: "Cursos e turmas", about: "Turmas organizadas, acompanhamento de perto e um jeito de ensinar que faz sentido.", features: [["Turmas reduzidas", "Mais atenção para cada aluno."], ["Acompanhamento", "Evolução medida de perto."], ["Horários flexíveis", "Opções para a sua rotina."]], icon: 'edu',
    kicker: 'Aprender com propósito',
    heads: ['Aprender pode ser leve e eficiente.', 'O próximo passo começa aqui.', 'Ensino que acompanha você.'],
    sub: 'Tire suas dúvidas e agende uma visita pelo WhatsApp.',
    services: [['Turmas e horários', 'Opções para a sua rotina.'], ['Aula ou visita experimental', 'Conheça antes de matricular.'], ['Acompanhamento', 'Evolução acompanhada de perto.'], ['Matrículas abertas', 'Consulte as vagas pelo WhatsApp.']],
    cta: 'Falar sobre matrícula', cta2: 'Ver cursos', palette: ['#f7f7ff', '#16163a', '#4f46e5', '#ffb020'], q: ['classroom students', 'education learning'],
  },
  auto: {
    nav: "Serviços", title: "Serviços para o seu carro", about: "Diagnóstico honesto, orçamento explicado e serviço entregue no prazo combinado.", features: [["Orçamento claro", "Você aprova antes de começar."], ["Serviço caprichado", "Atenção a cada detalhe."], ["Prazo combinado", "Seu carro pronto quando prometido."]], icon: 'auto',
    kicker: 'Seu carro em boas mãos',
    heads: ['Diagnóstico honesto, serviço bem feito.', 'Carro em dia, cabeça tranquila.', 'Do orçamento à entrega, tudo claro.'],
    sub: 'Mande o modelo do carro e o problema pelo WhatsApp e receba um retorno.',
    services: [['Orçamento pelo WhatsApp', 'Conte o que está acontecendo e mande fotos.'], ['Revisão e manutenção', 'Prevenção para evitar surpresa na estrada.'], ['Agendamento', 'Marque o melhor dia para deixar o carro.'], ['Atendimento transparente', 'Você entende o que vai ser feito.']],
    cta: 'Pedir orçamento', cta2: 'Ver serviços', palette: ['#111214', '#f4f4f4', '#ffcc00', '#ff3b30'], q: ['car mechanic garage', 'car service'],
  },
  home: {
    nav: "Serviços", title: "O que fazemos", about: "Do primeiro orçamento à entrega, você acompanha cada etapa da sua obra.", features: [["Orçamento sem compromisso", "Mande fotos pelo WhatsApp."], ["Equipe experiente", "Mão de obra caprichosa."], ["Prazo combinado", "Cronograma claro."]], icon: 'home',
    kicker: 'Casa e construção',
    heads: ['Do projeto à entrega, sem dor de cabeça.', 'Qualidade que aparece no acabamento.', 'Sua obra com quem resolve.'],
    sub: 'Peça seu orçamento pelo WhatsApp: mande fotos e medidas.',
    services: [['Orçamento sem compromisso', 'Mande fotos e medidas pelo WhatsApp.'], ['Visita técnica', 'Avaliação no local quando precisar.'], ['Prazo combinado', 'Cronograma claro do começo ao fim.'], ['Acabamento caprichado', 'Atenção aos detalhes.']],
    cta: 'Pedir orçamento', cta2: 'Ver trabalhos', palette: ['#f6f2ec', '#1f1a14', '#c0612b', '#2f4b3a'], q: ['interior design home', 'construction renovation'],
  },
  pro: {
    nav: "Áreas", title: "Áreas de atuação", about: "Atendimento personalizado, linguagem clara e acompanhamento em cada etapa.", features: [["Atendimento próximo", "Você fala com quem resolve."], ["Clareza", "Tudo explicado sem complicação."], ["Atendimento online", "Resolva sem sair de casa."]], icon: 'pro',
    kicker: 'Atendimento especializado',
    heads: ['Solução clara para o que você precisa.', 'Experiência a serviço do seu objetivo.', 'Atendimento próximo, resultado sério.'],
    sub: 'Explique sua situação pelo WhatsApp e receba um retorno.',
    services: [['Primeira conversa', 'Entender o caso antes de qualquer proposta.'], ['Atendimento personalizado', 'Cada cliente tem uma necessidade.'], ['Acompanhamento', 'Você sabe em que pé está.'], ['Atendimento online', 'Resolva muita coisa sem sair de casa.']],
    cta: 'Falar com um especialista', cta2: 'Como trabalhamos', palette: ['#f5f6f8', '#0f1b2d', '#1d4ed8', '#c9a227'], q: ['office meeting', 'professional workspace'],
  },
  shop: {
    nav: "Produtos", title: "Destaques da loja", about: "Produtos escolhidos com cuidado e atendimento de verdade, na loja ou pelo WhatsApp.", features: [["Atendimento pelo WhatsApp", "Tire dúvidas na hora."], ["Retirada ou entrega", "Como for melhor para você."], ["Novidades sempre", "Coleções e produtos novos."]], icon: 'shop',
    kicker: 'Loja e atendimento',
    heads: ['Tudo o que você procura, com atendimento de verdade.', 'Escolha, peça e receba.', 'Sua loja favorita, agora no celular.'],
    sub: 'Consulte produtos, disponibilidade e entrega pelo WhatsApp.',
    services: [['Atendimento pelo WhatsApp', 'Tire dúvidas e reserve produtos.'], ['Retirada na loja', 'Separe pelo celular e passe para buscar.'], ['Entrega', 'Consulte a região e o prazo.'], ['Novidades', 'Peça para receber as novidades.']],
    cta: 'Falar com a loja', cta2: 'Ver produtos', palette: ['#fbf7ff', '#1b1230', '#7c3aed', '#ff7a59'], q: ['shop store', 'retail products'],
  },
  biz: {
    nav: "Soluções", title: "Soluções para empresas", about: "Capacidade produtiva, prazos cumpridos e atendimento técnico para o seu negócio.", features: [["Qualidade", "Processo acompanhado de perto."], ["Prazo", "Entrega previsível."], ["Atendimento técnico", "Suporte para especificar."]], icon: 'biz',
    kicker: 'Soluções para empresas',
    heads: ['Capacidade, prazo e qualidade para o seu negócio.', 'Parceiro de quem produz.', 'Do pedido à entrega, com previsibilidade.'],
    sub: 'Solicite uma cotação pelo WhatsApp ou por e-mail.',
    services: [['Cotação rápida', 'Envie a especificação e receba o retorno.'], ['Atendimento a empresas', 'Condições para compras recorrentes.'], ['Logística', 'Entrega combinada com a sua operação.'], ['Qualidade', 'Processo acompanhado em cada etapa.']],
    cta: 'Pedir cotação', cta2: 'Conhecer a empresa', palette: ['#f3f5f7', '#0c1720', '#0e7490', '#f59e0b'], q: ['factory industry', 'warehouse logistics'],
  },
  stay: {
    nav: "Espaços", title: "Conheça os espaços", about: "Conforto, atenção aos detalhes e uma experiência para lembrar.", features: [["Conforto", "Ambientes pensados para você."], ["Atendimento", "Equipe atenta."], ["Localização", "Fácil de chegar."]], icon: 'stay',
    kicker: 'Estadias e eventos',
    heads: ['Momentos que ficam na memória.', 'Seu próximo descanso começa aqui.', 'Lugar certo para a ocasião certa.'],
    sub: 'Consulte datas e disponibilidade pelo WhatsApp.',
    services: [['Consulta de datas', 'Veja a disponibilidade pelo WhatsApp.'], ['Atendimento dedicado', 'Ajuda para planejar cada detalhe.'], ['Estrutura', 'Conheça os espaços e as opções.'], ['Pacotes', 'Peça as condições para o seu período.']],
    cta: 'Consultar datas', cta2: 'Conhecer o espaço', palette: ['#f4f1ea', '#1b2420', '#2f7d5b', '#e9a23b'], q: ['hotel room', 'event venue'],
  },
};

const GROUP_BY_LABEL = {
  'Alimentação': 'food', 'Saúde': 'health', 'Beleza': 'beauty', 'Fitness e educação': 'edu', 'Automotivo': 'auto',
  'Casa e construção': 'home', 'Serviços profissionais': 'pro', 'Comércio': 'shop', 'Empresas e indústria': 'biz', 'Hospedagem e eventos': 'stay',
};

// Ajustes por segmento: o que muda em relação ao grupo.
const N = {
  lanchonete: { nav: 'Cardápio', title: 'Os mais pedidos', heads: ['Fome não espera.', 'Smash, cheddar e muito sabor.', 'O burger que o bairro ama.'], services: [['Burgers artesanais', 'Montados na hora, do jeito que você pedir.', 'gourmet burger'], ['Combos', 'Burger, batata e bebida.', 'burger fries combo'], ['Porções', 'Para dividir com a galera.', 'french fries'], ['Bebidas e shakes', 'Para acompanhar.', 'milkshake']], q: ['burger', 'hamburger fries'], palette: ['#140c08', '#fff1e0', '#ff5a1f', '#ffd23f'], cta: 'Pedir agora' },
  pizzaria: { nav: 'Cardápio', title: 'Sabores da casa', heads: ['Massa leve, forno quente.', 'Pizza boa chega rápido.', 'A noite pede pizza.'], services: [['Pizzas tradicionais', 'Os sabores clássicos, bem recheados.', 'pepperoni pizza'], ['Pizzas especiais', 'Combinações da casa.', 'gourmet pizza'], ['Pizzas doces', 'Para fechar a noite.', 'chocolate dessert pizza'], ['Bebidas', 'Para acompanhar.', 'soda drinks']], q: ['pizza', 'pizza oven'], palette: ['#170d0a', '#fff4ea', '#e63c2c', '#3fae5a'], cta: 'Pedir pizza' },
  restaurante: { heads: ['Comida feita com cuidado.', 'Almoço caprichado, todo dia.', 'Sente, prove e volte.'], q: ['restaurant dish', 'restaurant interior'] },
  confeitaria: { heads: ['Doce na medida certa.', 'Bolos que viram lembrança.', 'Encomende a sua festa.'], services: [['Bolos sob encomenda', 'Para aniversários e datas especiais.', 'birthday cake'], ['Doces finos', 'Para festas e presentes.', 'chocolate truffles'], ['Tortas', 'Fatias e inteiras.', 'pie slice'], ['Cafés e salgados', 'Para o seu lanche.', 'coffee pastry']], q: ['cake bakery', 'pastry desserts'], palette: ['#fff7f4', '#3a1d24', '#e2557d', '#f6b73c'], cta: 'Fazer encomenda' },
  padaria: { heads: ['Pão quentinho toda hora.', 'O café da manhã do bairro.', 'Fornada fresca, sabor de casa.'], q: ['bakery bread', 'coffee bakery'] },
  bar: { heads: ['O ponto de encontro da galera.', 'Gelada, petisco e boa conversa.', 'A noite começa aqui.'], q: ['bar drinks', 'pub beer'], palette: ['#0e0b14', '#f7f1ff', '#ff3d81', '#ffcf3d'], cta: 'Reservar mesa' },
  dentista: { heads: ['Seu sorriso merece cuidado de verdade.', 'Sorrir sem receio.', 'Odontologia com atenção a cada detalhe.'], services: [['Avaliação odontológica', 'Entender o seu caso antes de tudo.', 'dentist patient'], ['Prevenção e limpeza', 'Cuidado regular para evitar problemas.', 'dental cleaning'], ['Estética do sorriso', 'Consulte os tratamentos disponíveis.', 'beautiful smile'], ['Ortodontia', 'Consulte as opções de aparelho.', 'dental braces']], q: ['dentist', 'dental clinic'], palette: ['#f2f8fb', '#0b2533', '#0a84c6', '#59d3c5'], cta: 'Agendar avaliação' },
  estetica: { heads: ['Cuidar de você é o nosso trabalho.', 'Autoestima com resultado.', 'Tratamentos pensados para você.'], q: ['skincare spa', 'facial treatment'], palette: ['#fbf5f2', '#2a1a1f', '#c86b85', '#e8c4a0'] },
  clinica: { q: ['medical clinic', 'doctor office'] },
  fisioterapia: { heads: ['Movimento sem dor.', 'Recupere a sua rotina.', 'Reabilitação com acompanhamento.'], q: ['physiotherapy', 'pilates studio'] },
  psicologia: { heads: ['Um espaço seguro para você.', 'Cuidar da mente é cuidar da vida.', 'Acolhimento e escuta.'], q: ['calm therapy room', 'psychology office'], palette: ['#f6f4f0', '#22302b', '#5b8a72', '#d9a46c'] },
  nutricao: { heads: ['Comer bem sem complicar.', 'Um plano que cabe na sua rotina.', 'Saúde começa no prato.'], q: ['healthy food', 'nutrition vegetables'] },
  veterinario: { heads: ['Seu pet em boas mãos.', 'Cuidado com quem você ama.', 'Saúde para quem é da família.'], q: ['veterinarian dog', 'cat vet'] },
  otica: { heads: ['Enxergue bem, com estilo.', 'Óculos que combinam com você.', 'Visão em dia.'], q: ['eyeglasses', 'optical store'] },
  salao: { heads: ['Cabelo do jeito que você sonha.', 'Seu momento de cuidar de você.', 'Corte, cor e autoestima.'], q: ['hair salon', 'hairdresser'] },
  barbearia: { heads: ['Corte na régua, barba alinhada.', 'Estilo que se mantém.', 'Seu horário na cadeira.'], q: ['barbershop', 'barber'], palette: ['#0f0d0b', '#f3ede4', '#c8a165', '#b23a2b'], cta: 'Agendar corte' },
  unhas: { heads: ['Unhas impecáveis, sem pressa.', 'Detalhe que faz diferença.', 'Esmalte, cuidado e capricho.'], q: ['manicure nails', 'nail salon'] },
  academia: { group: 'fitness', q: ['gym', 'fitness training'] },
  idiomas: { heads: ['Fale com confiança.', 'Um novo idioma, novas portas.', 'Do básico à fluência.'], q: ['language class', 'students learning'] },
  autoescola: { heads: ['Sua habilitação, sem enrolação.', 'Do primeiro passo à CNH.', 'Dirija com segurança.'], q: ['driving lesson car', 'driving school'] },
  oficina: { q: ['car mechanic', 'auto repair'] },
  estetica_auto: { heads: ['Seu carro brilhando de novo.', 'Cuidado que dá para ver.', 'Detalhe por detalhe.'], q: ['car detailing', 'car wash polish'] },
  petshop: { heads: ['Tudo para o seu pet ser feliz.', 'Banho, tosa e carinho.', 'Quem ama, cuida.'], services: [['Banho e tosa', 'Agende pelo WhatsApp.', 'dog grooming'], ['Rações e acessórios', 'Consulte marcas e preços.', 'pet food store'], ['Brinquedos', 'Diversão garantida.', 'dog toys'], ['Cuidado com gatos', 'Atendimento para felinos.', 'cat grooming']], q: ['dog grooming', 'pet shop'], palette: ['#fff9ef', '#23180c', '#ff8a00', '#3bb273'], cta: 'Agendar banho' },
  moda: { heads: ['Estilo para cada momento.', 'Novidades que vestem bem.', 'A peça que faltava.'], q: ['fashion clothing store', 'clothes boutique'] },
  floricultura: { heads: ['Flores para dizer o que sente.', 'Presentes que encantam.', 'Arranjos feitos com carinho.'], q: ['flowers bouquet', 'florist'] },
  imobiliaria: { group: 'pro', heads: ['O imóvel certo para a sua próxima fase.', 'Comprar, vender ou alugar com segurança.', 'Encontre o seu lugar.'], q: ['house real estate', 'apartment interior'] },
  advocacia: { heads: ['Seus direitos, bem defendidos.', 'Orientação jurídica clara e próxima.', 'Segurança para decidir.'], q: ['law office', 'lawyer books'] },
  contabilidade: { heads: ['Contas em dia, empresa tranquila.', 'Contabilidade que explica.', 'Menos burocracia, mais foco no negócio.'], q: ['accounting office', 'business finance'] },
  fabricante: { heads: ['Produção própria, qualidade de fábrica.', 'Do nosso parque fabril para o seu negócio.', 'Fabricamos para quem revende.'], q: ['factory production line', 'manufacturing'] },
  industria: { heads: ['Indústria que entrega no prazo.', 'Capacidade técnica para o seu projeto.', 'Precisão em cada peça.'], q: ['industrial machinery', 'metal factory'] },
  transportadora: { heads: ['Sua carga no destino, no prazo.', 'Logística sem surpresa.', 'Transporte com rastreio e cuidado.'], q: ['truck logistics', 'cargo truck'] },
  hospedagem: { q: ['hotel room', 'inn bedroom'] },
  eventos: { heads: ['Seu evento do jeito que você imaginou.', 'Celebre com quem entende de festa.', 'Espaço, estrutura e cuidado.'], q: ['event party venue', 'wedding party'] },
};

export function contentFor(nicheId, groupLabel, nicheLabel) {
  const ns = NICHE_SITE[nicheId] || {};
  const nk = { ...(N[nicheId] || {}), ...Object.fromEntries(Object.entries({ heads: ns.h, services: ns.s, features: ns.f, palette: ns.p, q: ns.q, nav: ns.nav, title: ns.title, cta: ns.cta, group: ns.group, menu: ns.menu }).filter(([, v]) => v)) };
  const gk = G[nk.group || GROUP_BY_LABEL[groupLabel]] || (groupLabel === 'Fitness e educação' && /academ|fit/.test(nicheId) ? G.fitness : G.pro);
  const label = String(nicheLabel || '').split('(')[0].trim();
  return {
    kicker: nk.kicker || gk.kicker,
    heads: nk.heads || gk.heads,
    sub: nk.sub || gk.sub,
    services: nk.services || gk.services,
    cta: nk.cta || gk.cta,
    cta2: nk.cta2 || gk.cta2,
    palette: nk.palette || gk.palette,
    queries: nk.q || gk.q,
    nav: nk.nav || gk.nav,
    title: nk.title || gk.title,
    about: nk.about || gk.about,
    features: nk.features || gk.features,
    icon: gk.icon,
    menu: nk.menu || null,
    label,
    group: nk.group || GROUP_BY_LABEL[groupLabel] || 'pro',
  };
}
