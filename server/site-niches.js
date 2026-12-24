// Conteúdo próprio de cada segmento para os modelos de site.
// h: 3 títulos · s: 4 categorias [título, texto, busca de foto em inglês] · f: 3 diferenciais
// nav/title: nome da seção principal · cta: botão principal · q: fotos de capa/sobre · p: paleta [fundo, tinta, cor, cor 2]
// Nada aqui afirma fato da empresa (preço, prêmio, anos, número de clientes).

export const NICHE_SITE = {
  // ------------------------------------------------------------ Alimentação
  lanchonete: {
    menu: [{ cat: 'Burgers', q: 'burger', items: [['Smash da casa', 'Pão brioche, carne smash e cheddar.'], ['Bacon duplo', 'Duas carnes, bacon crocante e cheddar.'], ['Salada', 'Carne, queijo, alface, tomate e molho da casa.']] }, { cat: 'Combos', q: 'burger fries', items: [['Combo smash', 'Burger, batata e bebida.'], ['Combo dupla', 'Dois burgers e uma batata grande.']] }, { cat: 'Porções', q: 'french fries', items: [['Batata frita', 'Crocante, com molho.'], ['Onion rings', 'Anéis de cebola empanados.']] }, { cat: 'Bebidas', q: 'milkshake', items: [['Milkshake', 'Chocolate, morango ou baunilha.'], ['Refrigerante', 'Lata ou garrafa.']] }],
    nav: 'Cardápio', title: 'Os mais pedidos', cta: 'Pedir agora', p: ['#140c08', '#fff1e0', '#ff5a1f', '#ffd23f'], q: ['gourmet burger', 'burger restaurant'],
    h: ['Fome não espera.', 'Smash, cheddar e muito sabor.', 'O burger que o bairro ama.'],
    s: [['Burgers artesanais', 'Montados na hora, do jeito que você pedir.', 'gourmet burger'], ['Combos', 'Burger, batata e bebida.', 'burger fries combo'], ['Porções', 'Para dividir com a galera.', 'french fries'], ['Bebidas e shakes', 'Para acompanhar.', 'milkshake']],
    f: [['Feito na hora', 'Sai da chapa direto para você.'], ['Pedido pelo WhatsApp', 'Rápido e sem complicação.'], ['Delivery e retirada', 'Do jeito que for melhor.']],
  },
  pizzaria: {
    menu: [{ cat: 'Tradicionais', q: 'pizza', items: [['Calabresa', 'Calabresa, cebola e azeitona.'], ['Mussarela', 'Mussarela, tomate e orégano.'], ['Portuguesa', 'Presunto, ovo, cebola e azeitona.']] }, { cat: 'Especiais', q: 'gourmet pizza', items: [['Quatro queijos', 'Mussarela, provolone, parmesão e gorgonzola.'], ['Frango com requeijão', 'Frango desfiado e requeijão cremoso.']] }, { cat: 'Doces', q: 'chocolate dessert', items: [['Chocolate', 'Chocolate ao leite e granulado.'], ['Romeu e Julieta', 'Goiabada com queijo.']] }, { cat: 'Bebidas', q: 'soft drink', items: [['Refrigerante', '2 litros ou lata.'], ['Suco', 'Natural.']] }],
    nav: 'Cardápio', title: 'Sabores da casa', cta: 'Pedir pizza', p: ['#170d0a', '#fff4ea', '#e63c2c', '#3fae5a'], q: ['pizza', 'pizza oven'],
    h: ['Massa leve, forno quente.', 'Pizza boa chega rápido.', 'A noite pede pizza.'],
    s: [['Pizzas tradicionais', 'Os sabores clássicos, bem recheados.', 'pepperoni pizza'], ['Pizzas especiais', 'Combinações da casa.', 'gourmet pizza'], ['Pizzas doces', 'Para fechar a noite.', 'chocolate dessert pizza'], ['Bebidas', 'Para acompanhar.', 'soda drinks']],
    f: [['Forno quente', 'Massa assada na hora.'], ['Delivery', 'Consulte a taxa do seu bairro.'], ['Pedido fácil', 'Chame no WhatsApp.']],
  },
  restaurante: {
    menu: [{ cat: 'Pratos do dia', q: 'lunch plate', items: [['Prato executivo', 'Arroz, feijão, salada e a carne do dia.'], ['Frango grelhado', 'Com arroz, feijão e salada.']] }, { cat: 'Da casa', q: 'steak dish', items: [['Filé à parmegiana', 'Com arroz e batata frita.'], ['Picanha na chapa', 'Com farofa e vinagrete.']] }, { cat: 'Sobremesas', q: 'dessert', items: [['Pudim', 'Pudim de leite.'], ['Mousse', 'Maracujá ou chocolate.']] }, { cat: 'Bebidas', q: 'fresh juice', items: [['Suco natural', 'Frutas da estação.'], ['Refrigerante', 'Lata.']] }],
    nav: 'Cardápio', title: 'Do nosso cardápio', cta: 'Reservar ou pedir', p: ['#1a120c', '#fbf3e8', '#c2410c', '#e8b04a'], q: ['restaurant dish', 'restaurant interior'],
    h: ['Comida feita com cuidado.', 'Almoço caprichado, todo dia.', 'Sente, prove e volte.'],
    s: [['Pratos do dia', 'Opções que mudam durante a semana.', 'lunch plate food'], ['Pratos da casa', 'As receitas que são a cara do lugar.', 'gourmet dish'], ['Sobremesas', 'Para terminar bem.', 'dessert plate'], ['Bebidas', 'Sucos, refrigerantes e mais.', 'fresh juice drinks']],
    f: [['Comida caseira', 'Tempero de verdade.'], ['Ambiente agradável', 'Para almoço ou jantar.'], ['Pedidos e reservas', 'Pelo WhatsApp.']],
  },
  confeitaria: {
    menu: [{ cat: 'Bolos', q: 'cake', items: [['Bolo de chocolate', 'Massa fofinha e recheio cremoso.'], ['Bolo de morango', 'Com chantilly e morangos.']] }, { cat: 'Doces', q: 'chocolate truffles', items: [['Brigadeiro gourmet', 'Vários sabores.'], ['Bem-casado', 'Para festas e presentes.']] }, { cat: 'Tortas', q: 'pie', items: [['Torta de limão', 'Fatia ou inteira.'], ['Cheesecake', 'Com calda de frutas vermelhas.']] }, { cat: 'Cafés', q: 'coffee', items: [['Café espresso', 'Para acompanhar o doce.'], ['Cappuccino', 'Cremoso.']] }],
    nav: 'Doces', title: 'Feito para celebrar', cta: 'Fazer encomenda', p: ['#fff7f4', '#3a1d24', '#e2557d', '#f6b73c'], q: ['cake bakery', 'pastry desserts'],
    h: ['Doce na medida certa.', 'Bolos que viram lembrança.', 'Encomende a sua festa.'],
    s: [['Bolos sob encomenda', 'Para aniversários e datas especiais.', 'birthday cake'], ['Doces finos', 'Para festas e presentes.', 'chocolate truffles'], ['Tortas', 'Fatias e inteiras.', 'pie slice'], ['Cafés e salgados', 'Para o seu lanche.', 'coffee pastry']],
    f: [['Feito à mão', 'Cada encomenda com capricho.'], ['Sabores para escolher', 'Monte do seu jeito.'], ['Encomenda pelo WhatsApp', 'Combine data e tamanho.']],
  },
  padaria: {
    menu: [{ cat: 'Pães', q: 'bread', items: [['Pão francês', 'Fornadas ao longo do dia.'], ['Pão de queijo', 'Quentinho.']] }, { cat: 'Café da manhã', q: 'breakfast', items: [['Café com leite', 'Para começar o dia.'], ['Misto quente', 'Pão, presunto e queijo.']] }, { cat: 'Bolos e doces', q: 'cake', items: [['Bolo caseiro', 'Fatia ou inteiro.'], ['Sonho', 'Recheado.']] }, { cat: 'Salgados', q: 'pastry', items: [['Coxinha', 'Frango com catupiry.'], ['Esfiha', 'Carne ou queijo.']] }],
    nav: 'Produtos', title: 'Saindo do forno', cta: 'Fazer pedido', p: ['#fbf4ea', '#2d1d10', '#b45309', '#f2c14e'], q: ['bakery bread', 'coffee bakery'],
    h: ['Pão quentinho toda hora.', 'O café da manhã do bairro.', 'Fornada fresca, sabor de casa.'],
    s: [['Pães', 'Francês, integral e especiais.', 'fresh bread'], ['Café da manhã', 'Para começar bem o dia.', 'breakfast coffee croissant'], ['Bolos e doces', 'Para o lanche da tarde.', 'bakery cakes'], ['Salgados', 'Assados e fritos.', 'savory pastries']],
    f: [['Fornadas ao longo do dia', 'Sempre fresquinho.'], ['Encomendas', 'Para festas e eventos.'], ['Pedido pelo WhatsApp', 'Separe antes de chegar.']],
  },
  bar: {
    menu: [{ cat: 'Petiscos', q: 'appetizer', items: [['Batata com cheddar', 'Para dividir.'], ['Calabresa acebolada', 'Com pão.']] }, { cat: 'Drinks', q: 'cocktail', items: [['Caipirinha', 'Limão, morango ou maracujá.'], ['Gin tônica', 'Com especiarias.']] }, { cat: 'Cervejas', q: 'beer', items: [['Long neck', 'Bem gelada.'], ['Chopp', 'Na pressão.']] }, { cat: 'Porções', q: 'food platter', items: [['Porção mista', 'Para a mesa toda.'], ['Frango a passarinho', 'Crocante.']] }],
    nav: 'Cardápio', title: 'Para a mesa', cta: 'Reservar mesa', p: ['#0e0b14', '#f7f1ff', '#ff3d81', '#ffcf3d'], q: ['bar drinks', 'pub beer'],
    h: ['O ponto de encontro da galera.', 'Gelada, petisco e boa conversa.', 'A noite começa aqui.'],
    s: [['Petiscos', 'Para dividir na mesa.', 'bar snacks appetizers'], ['Drinks', 'Clássicos e da casa.', 'cocktails bar'], ['Cervejas', 'Bem geladas.', 'cold beer glass'], ['Eventos', 'Reserve para aniversários e encontros.', 'friends party bar']],
    f: [['Ambiente animado', 'Para encontrar os amigos.'], ['Reservas', 'Garanta sua mesa.'], ['Atendimento rápido', 'Pedido pelo WhatsApp.']],
  },
  // ------------------------------------------------------------ Saúde
  dentista: {
    nav: 'Tratamentos', title: 'Cuidados para o seu sorriso', cta: 'Agendar avaliação', p: ['#f2f8fb', '#0b2533', '#0a84c6', '#59d3c5'], q: ['dentist', 'dental clinic'],
    h: ['Seu sorriso merece cuidado de verdade.', 'Sorrir sem receio.', 'Odontologia com atenção a cada detalhe.'],
    s: [['Avaliação odontológica', 'Entender o seu caso antes de tudo.', 'dentist patient'], ['Prevenção e limpeza', 'Cuidado regular para evitar problemas.', 'dental cleaning'], ['Estética do sorriso', 'Consulte os tratamentos disponíveis.', 'beautiful smile'], ['Ortodontia', 'Consulte as opções de aparelho.', 'dental braces']],
    f: [['Atendimento humano', 'Tudo explicado antes de começar.'], ['Ambiente confortável', 'Para você ficar tranquilo.'], ['Agendamento rápido', 'Pelo WhatsApp.']],
  },
  clinica: {
    nav: 'Especialidades', title: 'Especialidades', cta: 'Agendar consulta', p: ['#f3f8f7', '#0d2b2a', '#0f8c7e', '#7bd3c6'], q: ['medical clinic', 'doctor office'],
    h: ['Cuidado de verdade, do primeiro contato ao retorno.', 'Sua saúde em boas mãos.', 'Atendimento humano, perto de você.'],
    s: [['Consultas', 'Atendimento com hora marcada.', 'doctor consultation'], ['Exames', 'Consulte os exames disponíveis.', 'medical exam'], ['Check-up', 'Acompanhamento da sua saúde.', 'stethoscope health'], ['Retornos', 'Acompanhamento depois da consulta.', 'doctor patient talk']],
  },
  estetica: {
    nav: 'Tratamentos', title: 'Tratamentos', cta: 'Agendar avaliação', p: ['#fbf5f2', '#2a1a1f', '#c86b85', '#e8c4a0'], q: ['skincare spa', 'facial treatment'],
    h: ['Cuidar de você é o nosso trabalho.', 'Autoestima com resultado.', 'Tratamentos pensados para você.'],
    s: [['Tratamentos faciais', 'Limpeza e cuidados com a pele.', 'facial treatment'], ['Tratamentos corporais', 'Consulte os protocolos disponíveis.', 'body massage spa'], ['Massagens', 'Relaxamento e bem-estar.', 'massage therapy'], ['Avaliação', 'Para indicar o melhor para você.', 'beauty consultation']],
    f: [['Avaliação personalizada', 'Tratamento para o seu caso.'], ['Ambiente acolhedor', 'Seu momento de pausa.'], ['Hora marcada', 'Pelo WhatsApp.']],
  },
  fisioterapia: {
    nav: 'Tratamentos', title: 'Como podemos ajudar', cta: 'Agendar avaliação', p: ['#f3f8f6', '#11302a', '#139a74', '#8bd6b4'], q: ['physiotherapy', 'pilates studio'],
    h: ['Movimento sem dor.', 'Recupere a sua rotina.', 'Reabilitação com acompanhamento.'],
    s: [['Fisioterapia ortopédica', 'Para dores e lesões.', 'physiotherapy knee'], ['Pilates', 'Força, postura e equilíbrio.', 'pilates reformer'], ['Reabilitação', 'Depois de cirurgias ou lesões.', 'rehabilitation exercise'], ['RPG e postura', 'Consulte as técnicas disponíveis.', 'posture therapy']],
  },
  psicologia: {
    nav: 'Atendimentos', title: 'Formas de atendimento', cta: 'Agendar uma conversa', p: ['#f6f4f0', '#22302b', '#5b8a72', '#d9a46c'], q: ['calm therapy room', 'psychology office'],
    h: ['Um espaço seguro para você.', 'Cuidar da mente é cuidar da vida.', 'Acolhimento e escuta.'],
    s: [['Terapia individual', 'Um espaço só seu.', 'therapy session'], ['Atendimento online', 'De onde você estiver.', 'online video call therapy'], ['Terapia de casal', 'Consulte disponibilidade.', 'couple talking'], ['Orientação', 'Para dar o primeiro passo.', 'calm conversation']],
    f: [['Sigilo', 'Sua história é tratada com cuidado.'], ['Escuta sem julgamento', 'No seu tempo.'], ['Presencial ou online', 'Como for melhor.']],
  },
  nutricao: {
    nav: 'Atendimentos', title: 'Como funciona', cta: 'Agendar consulta', p: ['#f5faf2', '#1c2e17', '#4d9a2a', '#f2b33d'], q: ['healthy food', 'nutrition vegetables'],
    h: ['Comer bem sem complicar.', 'Um plano que cabe na sua rotina.', 'Saúde começa no prato.'],
    s: [['Consulta nutricional', 'Avaliação e plano alimentar.', 'nutritionist consultation'], ['Emagrecimento', 'Com acompanhamento.', 'healthy salad'], ['Nutrição esportiva', 'Para quem treina.', 'sports nutrition'], ['Atendimento online', 'De onde você estiver.', 'meal prep']],
  },
  veterinario: {
    nav: 'Serviços', title: 'Cuidado para o seu pet', cta: 'Agendar consulta', p: ['#f4f9fb', '#14303b', '#1f8fb3', '#f59e42'], q: ['veterinarian dog', 'cat vet'],
    h: ['Seu pet em boas mãos.', 'Cuidado com quem você ama.', 'Saúde para quem é da família.'],
    s: [['Consultas', 'Avaliação completa do seu pet.', 'veterinarian dog'], ['Vacinas', 'Mantenha a carteirinha em dia.', 'pet vaccination'], ['Exames', 'Consulte os exames disponíveis.', 'vet examination cat'], ['Banho e tosa', 'Consulte disponibilidade.', 'dog bath grooming']],
  },
  laboratorio: {
    nav: 'Exames', title: 'Exames', cta: 'Agendar exame', p: ['#f3f7fb', '#0f2236', '#2563eb', '#22c1c3'], q: ['medical laboratory', 'blood test lab'],
    h: ['Resultados com confiança.', 'Exames com agilidade e cuidado.', 'Seu exame sem complicação.'],
    s: [['Exames de sangue', 'Consulte o preparo.', 'blood test'], ['Check-up', 'Pacotes de exames.', 'medical checkup'], ['Coleta', 'Consulte horários.', 'laboratory sample'], ['Resultados', 'Consulte a forma de entrega.', 'lab results doctor']],
  },
  manipulacao: {
    nav: 'Serviços', title: 'Fórmulas e cuidados', cta: 'Enviar receita', p: ['#f5f9f6', '#11281c', '#16a34a', '#a3e635'], q: ['pharmacy compounding', 'pharmacy'],
    h: ['Sua fórmula, do jeito certo.', 'Manipulação com cuidado.', 'Mande a receita e a gente cuida do resto.'],
    s: [['Fórmulas sob receita', 'Envie a receita pelo WhatsApp.', 'pharmacy prescription'], ['Dermocosméticos', 'Cuidados com a pele.', 'skincare products'], ['Suplementos', 'Consulte as opções.', 'supplements capsules'], ['Entrega', 'Consulte a região atendida.', 'pharmacy delivery']],
  },
  otica: {
    nav: 'Produtos', title: 'Para enxergar bem', cta: 'Falar com a ótica', p: ['#f6f6fb', '#15152b', '#4f46e5', '#f97316'], q: ['eyeglasses', 'optical store'],
    h: ['Enxergue bem, com estilo.', 'Óculos que combinam com você.', 'Visão em dia.'],
    s: [['Óculos de grau', 'Armações para todos os estilos.', 'eyeglasses frames'], ['Óculos de sol', 'Proteção com estilo.', 'sunglasses'], ['Lentes de contato', 'Consulte as opções.', 'contact lenses'], ['Ajustes e consertos', 'Traga seus óculos.', 'optician glasses repair']],
  },
  // ------------------------------------------------------------ Serviços profissionais
  advocacia: {
    nav: 'Áreas', title: 'Áreas de atuação', cta: 'Falar com um advogado', p: ['#f5f4f1', '#16130f', '#8b5e34', '#1f2a44'], q: ['law office', 'lawyer books'],
    h: ['Seus direitos, bem defendidos.', 'Orientação jurídica clara e próxima.', 'Segurança para decidir.'],
    s: [['Direito de família', 'Divórcio, guarda e pensão.', 'family law'], ['Direito trabalhista', 'Orientação para trabalhadores e empresas.', 'business meeting law'], ['Direito do consumidor', 'Quando seus direitos não são respeitados.', 'contract signing'], ['Direito previdenciário', 'Aposentadoria e benefícios.', 'documents paperwork']],
  },
  contabilidade: {
    nav: 'Serviços', title: 'Como ajudamos sua empresa', cta: 'Falar com um contador', p: ['#f3f6fa', '#0f1b2d', '#1d4ed8', '#10b981'], q: ['accounting office', 'business finance'],
    h: ['Contas em dia, empresa tranquila.', 'Contabilidade que explica.', 'Menos burocracia, mais foco no negócio.'],
    s: [['Abertura de empresa', 'Do CNPJ ao alvará.', 'business startup'], ['Contabilidade mensal', 'Impostos e obrigações em dia.', 'accounting calculator'], ['Departamento pessoal', 'Folha e admissões.', 'office team'], ['MEI', 'Orientação para quem está começando.', 'small business owner']],
  },
  imobiliaria: {
    nav: 'Imóveis', title: 'Como podemos ajudar', cta: 'Falar com um corretor', p: ['#f6f5f2', '#1b1a17', '#0f766e', '#d4a017'], q: ['house real estate', 'apartment interior'],
    h: ['O imóvel certo para a sua próxima fase.', 'Comprar, vender ou alugar com segurança.', 'Encontre o seu lugar.'],
    s: [['Comprar', 'Ajudamos a encontrar o imóvel.', 'modern house'], ['Alugar', 'Opções para morar ou trabalhar.', 'apartment living room'], ['Vender', 'Anuncie seu imóvel.', 'house for sale'], ['Avaliação', 'Saiba quanto vale o seu imóvel.', 'real estate agent']],
  },
  arquitetura: {
    nav: 'Projetos', title: 'O que projetamos', cta: 'Falar sobre o projeto', p: ['#f4f3f0', '#191816', '#1f1f1f', '#c08a5b'], q: ['modern architecture', 'interior design living room'],
    h: ['Espaços que contam a sua história.', 'Projeto bem feito, obra sem surpresa.', 'Arquitetura para viver melhor.'],
    s: [['Projetos residenciais', 'Casas e apartamentos.', 'modern house architecture'], ['Interiores', 'Ambientes funcionais e bonitos.', 'interior design'], ['Projetos comerciais', 'Lojas e escritórios.', 'office interior design'], ['Acompanhamento de obra', 'Do projeto à entrega.', 'architect construction site']],
  },
  seguros: {
    nav: 'Seguros', title: 'Proteção para o que importa', cta: 'Fazer cotação', p: ['#f3f6fa', '#0f1c2e', '#2563eb', '#f59e0b'], q: ['family protection', 'car insurance'],
    h: ['Proteção para o que importa.', 'O seguro certo, sem complicação.', 'Tranquilidade para você e sua família.'],
    s: [['Seguro auto', 'Cotação pelo WhatsApp.', 'car on road'], ['Seguro residencial', 'Proteção para sua casa.', 'house home'], ['Seguro de vida', 'Para quem você ama.', 'happy family'], ['Empresarial', 'Proteção para o seu negócio.', 'small business shop']],
  },
  fotografia: {
    nav: 'Ensaios', title: 'Ensaios e eventos', cta: 'Pedir orçamento', p: ['#0f0f10', '#f4f4f2', '#e2b04a', '#ffffff'], q: ['photographer camera', 'wedding photography'],
    h: ['Momentos que ficam para sempre.', 'Fotos que contam a sua história.', 'Seu momento, do melhor ângulo.'],
    s: [['Casamentos', 'Do making of à festa.', 'wedding photography'], ['Ensaios', 'Individuais, casais e família.', 'portrait photoshoot'], ['Eventos', 'Aniversários e corporativos.', 'event photography'], ['Fotos para empresas', 'Produtos e equipe.', 'product photography']],
  },
  viagens: {
    nav: 'Viagens', title: 'Para onde você quer ir?', cta: 'Planejar viagem', p: ['#f2f8fb', '#0b2533', '#0284c7', '#f97316'], q: ['travel beach', 'airplane travel'],
    h: ['Sua próxima viagem começa aqui.', 'Viaje sem dor de cabeça.', 'Destinos do seu jeito.'],
    s: [['Pacotes nacionais', 'Praias, serras e cidades.', 'brazil beach'], ['Internacionais', 'Consulte destinos.', 'travel europe city'], ['Passagens', 'Cotação pelo WhatsApp.', 'airplane window'], ['Hospedagem', 'Hotéis e pousadas.', 'resort pool']],
  },
  provedor: {
    nav: 'Planos', title: 'Internet para cada necessidade', cta: 'Consultar disponibilidade', p: ['#0b1020', '#eef2ff', '#3b82f6', '#22d3ee'], q: ['fiber optic internet', 'home wifi'],
    h: ['Internet que acompanha você.', 'Conexão estável para casa e empresa.', 'Fibra até a sua porta.'],
    s: [['Para casa', 'Consulte as velocidades.', 'family using internet'], ['Para empresas', 'Conexão para o seu negócio.', 'office network'], ['Instalação', 'Consulte a sua região.', 'technician installing router'], ['Suporte', 'Atendimento pelo WhatsApp.', 'customer support headset']],
  },
  // ------------------------------------------------------------ Beleza
  salao: {
    nav: 'Serviços', title: 'Serviços', cta: 'Agendar horário', p: ['#fff6f3', '#2b1420', '#e0457b', '#ffb199'], q: ['hair salon', 'hairdresser'],
    h: ['Cabelo do jeito que você sonha.', 'Seu momento de cuidar de você.', 'Corte, cor e autoestima.'],
    s: [['Cortes', 'Femininos e masculinos.', 'hair cut salon'], ['Coloração', 'Mechas, luzes e tintura.', 'hair coloring'], ['Tratamentos', 'Hidratação e reconstrução.', 'hair treatment'], ['Escova e penteados', 'Para o dia a dia e eventos.', 'hair styling']],
  },
  barbearia: {
    nav: 'Serviços', title: 'Na cadeira', cta: 'Agendar corte', p: ['#0f0d0b', '#f3ede4', '#c8a165', '#b23a2b'], q: ['barbershop', 'barber'],
    h: ['Corte na régua, barba alinhada.', 'Estilo que se mantém.', 'Seu horário na cadeira.'],
    s: [['Corte', 'Do clássico ao degradê.', 'barber haircut'], ['Barba', 'Toalha quente e navalha.', 'beard trim barber'], ['Corte e barba', 'O combo completo.', 'barbershop chair'], ['Sobrancelha e acabamento', 'Os detalhes.', 'barber tools']],
    f: [['Hora marcada', 'Sem fila.'], ['Ambiente da casa', 'Para relaxar.'], ['Agende pelo WhatsApp', 'Rápido.']],
  },
  unhas: {
    nav: 'Serviços', title: 'Serviços', cta: 'Agendar horário', p: ['#fff5f8', '#2d1420', '#db2777', '#f9a8d4'], q: ['manicure nails', 'nail salon'],
    h: ['Unhas impecáveis, sem pressa.', 'Detalhe que faz diferença.', 'Esmalte, cuidado e capricho.'],
    s: [['Manicure e pedicure', 'O cuidado de sempre.', 'manicure'], ['Alongamento', 'Gel e fibra.', 'nail extensions'], ['Nail art', 'Desenhos e decorações.', 'nail art'], ['Spa dos pés', 'Relaxamento e cuidado.', 'pedicure spa']],
  },
  // ------------------------------------------------------------ Fitness e educação
  academia: {
    group: 'fitness', nav: 'Modalidades', title: 'Treine do seu jeito', cta: 'Agendar aula experimental', p: ['#0b0d10', '#f2f5f7', '#c6ff3d', '#3df2ff'], q: ['gym', 'fitness training'],
    h: ['Seu próximo nível começa hoje.', 'Treine com quem entende.', 'Constância vence. A gente ajuda.'],
    s: [['Musculação', 'Equipamentos para cada objetivo.', 'gym weights'], ['Aulas coletivas', 'Consulte a grade.', 'group fitness class'], ['Funcional', 'Força e condicionamento.', 'functional training'], ['Acompanhamento', 'Orientação para treinar com segurança.', 'personal trainer']],
  },
  idiomas: {
    nav: 'Cursos', title: 'Cursos', cta: 'Agendar aula experimental', p: ['#f6f7ff', '#16163a', '#4f46e5', '#f59e0b'], q: ['language class', 'students learning'],
    h: ['Fale com confiança.', 'Um novo idioma, novas portas.', 'Do básico à fluência.'],
    s: [['Inglês', 'Do básico ao avançado.', 'english class'], ['Espanhol', 'Para viagem e trabalho.', 'spanish lesson'], ['Aulas online', 'De onde você estiver.', 'online class laptop'], ['Para empresas', 'Turmas in company.', 'business english meeting']],
  },
  escola: {
    nav: 'Ensino', title: 'Ensino', cta: 'Agendar visita', p: ['#f7f8ff', '#16163a', '#2563eb', '#facc15'], q: ['school classroom', 'children learning'],
    h: ['Educação que acompanha cada aluno.', 'Aprender com alegria.', 'Um lugar para crescer.'],
    s: [['Educação infantil', 'Brincar e aprender.', 'kindergarten children'], ['Ensino fundamental', 'Base sólida.', 'elementary school class'], ['Atividades extras', 'Consulte as opções.', 'kids art class'], ['Visita à escola', 'Conheça o espaço.', 'school building']],
  },
  autoescola: {
    nav: 'Categorias', title: 'Sua habilitação', cta: 'Falar sobre matrícula', p: ['#f6f7f9', '#111827', '#e11d48', '#facc15'], q: ['driving lesson car', 'driving school'],
    h: ['Sua habilitação, sem enrolação.', 'Do primeiro passo à CNH.', 'Dirija com segurança.'],
    s: [['Carro (B)', 'Aulas práticas e teóricas.', 'driving lesson'], ['Moto (A)', 'Aulas para motociclistas.', 'motorcycle training'], ['Carro e moto (AB)', 'As duas categorias.', 'driving school car'], ['Aulas extras', 'Para quem já tem CNH.', 'car steering wheel']],
  },
  cursos: {
    nav: 'Cursos', title: 'Cursos', cta: 'Quero me inscrever', p: ['#f7f7ff', '#16163a', '#7c3aed', '#f59e0b'], q: ['students class', 'online course'],
    h: ['Aprenda uma profissão.', 'Seu próximo passo começa aqui.', 'Cursos práticos para a vida real.'],
    s: [['Cursos presenciais', 'Turmas com prática.', 'classroom students'], ['Cursos online', 'Estude no seu ritmo.', 'online learning laptop'], ['Certificado', 'Consulte cada curso.', 'graduation certificate'], ['Turmas novas', 'Consulte as datas.', 'students group']],
  },
  // ------------------------------------------------------------ Automotivo
  oficina: {
    nav: 'Serviços', title: 'Serviços para o seu carro', cta: 'Pedir orçamento', p: ['#111214', '#f4f4f4', '#ffcc00', '#ff3b30'], q: ['car mechanic', 'auto repair'],
    h: ['Diagnóstico honesto, serviço bem feito.', 'Carro em dia, cabeça tranquila.', 'Do orçamento à entrega, tudo claro.'],
    s: [['Revisão', 'Manutenção preventiva.', 'car mechanic engine'], ['Freios e suspensão', 'Segurança em primeiro lugar.', 'car brakes'], ['Troca de óleo', 'Rápida e bem feita.', 'oil change car'], ['Diagnóstico', 'Descubra o problema.', 'car diagnostic']],
  },
  autopecas: {
    nav: 'Produtos', title: 'Peças para o seu carro', cta: 'Consultar peça', p: ['#111214', '#f4f4f4', '#f97316', '#38bdf8'], q: ['car parts', 'auto parts store'],
    h: ['A peça certa, sem perder tempo.', 'Peças para todas as marcas.', 'Achou o problema? A peça está aqui.'],
    s: [['Peças de motor', 'Consulte pelo modelo.', 'car engine parts'], ['Freios', 'Pastilhas e discos.', 'brake pads'], ['Suspensão', 'Amortecedores e mais.', 'car suspension'], ['Óleos e filtros', 'Para a revisão.', 'motor oil']],
  },
  estetica_auto: {
    nav: 'Serviços', title: 'Cuidado com o seu carro', cta: 'Agendar serviço', p: ['#0b0c10', '#f2f4f8', '#38bdf8', '#a78bfa'], q: ['car detailing', 'car wash polish'],
    h: ['Seu carro brilhando de novo.', 'Cuidado que dá para ver.', 'Detalhe por detalhe.'],
    s: [['Lavagem detalhada', 'Por dentro e por fora.', 'car wash'], ['Polimento', 'Brilho e proteção.', 'car polishing'], ['Higienização interna', 'Bancos e carpetes.', 'car interior cleaning'], ['Vitrificação', 'Consulte disponibilidade.', 'ceramic coating car']],
  },
  // ------------------------------------------------------------ Casa e construção
  moveis: {
    nav: 'Ambientes', title: 'Móveis para cada ambiente', cta: 'Pedir orçamento', p: ['#f6f2ec', '#1f1a14', '#a16207', '#2f4b3a'], q: ['furniture living room', 'custom kitchen'],
    h: ['Móveis do jeito da sua casa.', 'Planejado para caber na sua vida.', 'Ambientes que você vai amar.'],
    s: [['Cozinhas', 'Planejadas sob medida.', 'modern kitchen'], ['Dormitórios', 'Guarda-roupas e cabeceiras.', 'bedroom wardrobe'], ['Salas', 'Painéis e estantes.', 'living room furniture'], ['Escritórios', 'Para trabalhar bem.', 'home office desk']],
  },
  construcao: {
    nav: 'Produtos', title: 'Tudo para a sua obra', cta: 'Fazer orçamento', p: ['#f6f3ee', '#1f1a14', '#ea580c', '#475569'], q: ['construction materials', 'hardware store'],
    h: ['Tudo para a sua obra, num lugar só.', 'Material certo, entrega combinada.', 'Da fundação ao acabamento.'],
    s: [['Material básico', 'Cimento, areia e mais.', 'cement bags'], ['Hidráulica e elétrica', 'Consulte disponibilidade.', 'plumbing pipes'], ['Acabamento', 'Pisos e revestimentos.', 'floor tiles'], ['Entrega', 'Consulte a região.', 'delivery truck materials']],
  },
  marmoraria: {
    nav: 'Produtos', title: 'Pedras para cada projeto', cta: 'Pedir orçamento', p: ['#f4f3f0', '#1c1b19', '#57534e', '#c2a26f'], q: ['marble countertop', 'granite kitchen'],
    h: ['Acabamento que dura a vida toda.', 'Pedras com corte preciso.', 'Do projeto à instalação.'],
    s: [['Bancadas', 'Cozinhas e banheiros.', 'kitchen countertop'], ['Escadas e pisos', 'Mármore e granito.', 'marble stairs'], ['Lavatórios', 'Sob medida.', 'bathroom sink stone'], ['Soleiras e peitoris', 'Os acabamentos.', 'stone slab']],
  },
  reformas: {
    nav: 'Serviços', title: 'O que fazemos', cta: 'Pedir orçamento', p: ['#f6f2ec', '#1f1a14', '#c0612b', '#2f4b3a'], q: ['home renovation', 'construction renovation'],
    h: ['Sua reforma sem dor de cabeça.', 'Do orçamento à entrega, tudo combinado.', 'Qualidade que aparece no acabamento.'],
    s: [['Reformas completas', 'Casas e apartamentos.', 'home renovation'], ['Pintura', 'Interna e externa.', 'painting wall'], ['Elétrica e hidráulica', 'Consulte os serviços.', 'electrician work'], ['Pisos e revestimentos', 'Assentamento.', 'tile installation']],
  },
  dedetizacao: {
    nav: 'Serviços', title: 'Controle de pragas', cta: 'Pedir orçamento', p: ['#f4f8f4', '#14261a', '#16a34a', '#facc15'], q: ['pest control', 'clean home'],
    h: ['Casa livre de pragas.', 'Proteção para sua casa e empresa.', 'Resolva de vez.'],
    s: [['Dedetização', 'Baratas e insetos.', 'pest control spraying'], ['Desratização', 'Controle de roedores.', 'pest control professional'], ['Descupinização', 'Proteção da madeira.', 'wood termite'], ['Limpeza de caixa d’água', 'Consulte o serviço.', 'water tank']],
  },
  // ------------------------------------------------------------ Comércio
  petshop: {
    nav: 'Serviços', title: 'Tudo para o seu pet', cta: 'Agendar banho', p: ['#fff9ef', '#23180c', '#ff8a00', '#3bb273'], q: ['dog grooming', 'pet shop'],
    h: ['Tudo para o seu pet ser feliz.', 'Banho, tosa e carinho.', 'Quem ama, cuida.'],
    s: [['Banho e tosa', 'Agende pelo WhatsApp.', 'dog grooming'], ['Rações e acessórios', 'Consulte marcas.', 'pet food store'], ['Brinquedos', 'Diversão garantida.', 'dog toys'], ['Cuidado com gatos', 'Atendimento para felinos.', 'cat grooming']],
  },
  moda: {
    nav: 'Coleção', title: 'Destaques da coleção', cta: 'Ver novidades', p: ['#faf7f5', '#181512', '#be185d', '#111111'], q: ['fashion clothing store', 'clothes boutique'],
    h: ['Estilo para cada momento.', 'Novidades que vestem bem.', 'A peça que faltava.'],
    s: [['Feminino', 'Peças para o dia a dia.', 'women fashion'], ['Masculino', 'Do casual ao social.', 'men fashion'], ['Acessórios', 'Para completar o look.', 'fashion accessories'], ['Novidades', 'Peça pelo WhatsApp.', 'clothing rack boutique']],
  },
  joalheria: {
    nav: 'Peças', title: 'Peças em destaque', cta: 'Falar com a joalheria', p: ['#0f0e0c', '#f6f1e7', '#d4af37', '#f5e6c4'], q: ['jewelry', 'gold rings'],
    h: ['Brilho para momentos únicos.', 'Joias que contam histórias.', 'Presentes que ficam.'],
    s: [['Alianças', 'Para o grande dia.', 'wedding rings'], ['Anéis', 'Peças para todos os estilos.', 'gold ring'], ['Colares e brincos', 'Para presentear.', 'necklace jewelry'], ['Consertos', 'Traga sua peça.', 'jeweler workshop']],
  },
  floricultura: {
    nav: 'Arranjos', title: 'Para presentear', cta: 'Encomendar flores', p: ['#fbf7f4', '#2a1a1f', '#db2777', '#65a30d'], q: ['flowers bouquet', 'florist'],
    h: ['Flores para dizer o que sente.', 'Presentes que encantam.', 'Arranjos feitos com carinho.'],
    s: [['Buquês', 'Para todas as ocasiões.', 'flower bouquet'], ['Arranjos', 'Para mesas e eventos.', 'flower arrangement'], ['Cestas', 'Café da manhã e presentes.', 'gift basket'], ['Entrega', 'Consulte a região.', 'flower delivery']],
  },
  tecnologia: {
    nav: 'Serviços', title: 'Tecnologia para você', cta: 'Pedir orçamento', p: ['#0b1020', '#eef2ff', '#6366f1', '#22d3ee'], q: ['computer repair', 'electronics store'],
    h: ['Tecnologia funcionando do seu lado.', 'Conserto rápido, atendimento de verdade.', 'Seu equipamento em boas mãos.'],
    s: [['Assistência técnica', 'Celulares e computadores.', 'phone repair'], ['Acessórios', 'Capas, cabos e mais.', 'phone accessories'], ['Montagem e upgrade', 'Deixe seu PC mais rápido.', 'computer building'], ['Suporte a empresas', 'Consulte os serviços.', 'it support office']],
  },
  grafica: {
    nav: 'Produtos', title: 'Impressos para o seu negócio', cta: 'Pedir orçamento', p: ['#f7f7f7', '#141414', '#e11d48', '#0ea5e9'], q: ['printing press', 'business cards'],
    h: ['Sua marca bem impressa.', 'Do arquivo ao impresso, rápido.', 'Impressão com qualidade.'],
    s: [['Cartões de visita', 'Vários acabamentos.', 'business cards'], ['Banners e placas', 'Para fachadas e eventos.', 'banner printing'], ['Adesivos', 'Corte especial.', 'stickers printing'], ['Materiais de papelaria', 'Folders e panfletos.', 'flyers printing']],
  },
  mercado: {
    nav: 'Setores', title: 'Tudo para o seu dia a dia', cta: 'Fazer pedido', p: ['#f6faf3', '#16240f', '#16a34a', '#f59e0b'], q: ['grocery store', 'supermarket produce'],
    h: ['Tudo o que a sua casa precisa.', 'Do hortifrúti à limpeza.', 'Compra rápida, pertinho de casa.'],
    s: [['Hortifrúti', 'Frutas e verduras.', 'fresh vegetables market'], ['Açougue', 'Consulte os cortes.', 'butcher meat'], ['Mercearia', 'O básico de casa.', 'grocery shelves'], ['Entrega', 'Peça pelo WhatsApp.', 'grocery delivery']],
  },
  // ------------------------------------------------------------ Empresas e indústria
  transportadora: {
    nav: 'Serviços', title: 'Soluções em transporte', cta: 'Pedir cotação', p: ['#f3f5f7', '#0c1720', '#0e7490', '#f59e0b'], q: ['truck logistics', 'cargo truck'],
    h: ['Sua carga no destino, no prazo.', 'Logística sem surpresa.', 'Transporte com rastreio e cuidado.'],
    s: [['Cargas fracionadas', 'Para envios menores.', 'cargo boxes'], ['Cargas fechadas', 'Caminhão dedicado.', 'truck highway'], ['Armazenagem', 'Consulte disponibilidade.', 'warehouse'], ['Rastreio', 'Acompanhe a entrega.', 'logistics tracking']],
  },
  distribuidora: {
    nav: 'Produtos', title: 'Para o seu estoque', cta: 'Pedir cotação', p: ['#f3f5f7', '#0c1720', '#0369a1', '#f97316'], q: ['warehouse distribution', 'boxes pallets'],
    h: ['Abastecimento no prazo.', 'Distribuição para o seu negócio.', 'Seu estoque sem falta.'],
    s: [['Linha de produtos', 'Consulte o catálogo.', 'warehouse shelves'], ['Atacado', 'Para revenda.', 'wholesale'], ['Entrega', 'Rotas na região.', 'delivery van'], ['Atendimento ao lojista', 'Pelo WhatsApp.', 'shop owner']],
  },
  veiculos: {
    nav: 'Estoque', title: 'Encontre seu próximo carro', cta: 'Ver estoque', p: ['#0e0f12', '#f2f3f5', '#dc2626', '#f5f5f5'], q: ['car dealership', 'used cars'],
    h: ['Seu próximo carro está aqui.', 'Carro bom, negócio claro.', 'Troque de carro sem complicação.'],
    s: [['Seminovos', 'Consulte o estoque.', 'used car'], ['Financiamento', 'Simule pelo WhatsApp.', 'car keys handshake'], ['Aceitamos troca', 'Avaliação do seu carro.', 'car dealership'], ['Documentação', 'A gente ajuda.', 'car documents']],
  },
  fabricante: {
    nav: 'Produtos', title: 'Linha de produção', cta: 'Pedir cotação', p: ['#f3f5f7', '#0c1720', '#0e7490', '#f59e0b'], q: ['factory production line', 'manufacturing'],
    h: ['Produção própria, qualidade de fábrica.', 'Do nosso parque fabril para o seu negócio.', 'Fabricamos para quem revende.'],
    s: [['Linha de produtos', 'Consulte o catálogo.', 'factory products'], ['Revenda', 'Condições para lojistas.', 'wholesale boxes'], ['Sob encomenda', 'Produção personalizada.', 'manufacturing workers'], ['Entrega', 'Logística para todo o país.', 'delivery truck']],
  },
  industria: {
    nav: 'Soluções', title: 'Capacidade técnica', cta: 'Pedir cotação', p: ['#f3f5f7', '#0c1720', '#475569', '#f59e0b'], q: ['industrial machinery', 'metal factory'],
    h: ['Indústria que entrega no prazo.', 'Capacidade técnica para o seu projeto.', 'Precisão em cada peça.'],
    s: [['Usinagem e corte', 'Consulte as capacidades.', 'cnc machining'], ['Projetos sob medida', 'Do desenho à peça.', 'engineering drawing'], ['Produção em série', 'Para volumes maiores.', 'factory production line'], ['Atendimento técnico', 'Suporte para especificar.', 'engineer factory']],
  },
  confeccao: {
    nav: 'Produção', title: 'O que produzimos', cta: 'Pedir orçamento', p: ['#faf7f5', '#181512', '#7c3aed', '#f472b6'], q: ['clothing factory', 'sewing workshop'],
    h: ['Sua marca bem costurada.', 'Confecção com qualidade e prazo.', 'Do tecido à peça pronta.'],
    s: [['Uniformes', 'Para empresas e escolas.', 'uniforms'], ['Marca própria', 'Produzimos para a sua marca.', 'clothing production'], ['Estamparia', 'Consulte as técnicas.', 'screen printing t-shirt'], ['Atacado', 'Para revenda.', 'clothing rack']],
  },
  // ------------------------------------------------------------ Hospedagem e eventos
  hospedagem: {
    nav: 'Acomodações', title: 'Acomodações', cta: 'Consultar datas', p: ['#f4f1ea', '#1b2420', '#2f7d5b', '#e9a23b'], q: ['hotel room', 'inn bedroom'],
    h: ['Seu próximo descanso começa aqui.', 'Conforto para a sua estadia.', 'Durma bem, aproveite mais.'],
    s: [['Quartos', 'Consulte as opções.', 'hotel room'], ['Café da manhã', 'Para começar bem o dia.', 'hotel breakfast'], ['Áreas de lazer', 'Conheça os espaços.', 'hotel pool'], ['Reservas', 'Pelo WhatsApp.', 'hotel reception']],
  },
  eventos: {
    nav: 'Eventos', title: 'Para cada ocasião', cta: 'Consultar datas', p: ['#0f0d16', '#f7f3ff', '#a855f7', '#f59e0b'], q: ['event party venue', 'wedding party'],
    h: ['Seu evento do jeito que você imaginou.', 'Celebre com quem entende de festa.', 'Espaço, estrutura e cuidado.'],
    s: [['Casamentos', 'Do sim à festa.', 'wedding reception'], ['Aniversários', 'Infantis e adultos.', 'birthday party'], ['Corporativos', 'Confraternizações e eventos.', 'corporate event'], ['Formaturas', 'Consulte disponibilidade.', 'graduation party']],
  },
};
