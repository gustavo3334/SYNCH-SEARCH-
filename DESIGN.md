# Design: Mesa do vendedor

Ferramenta usada o dia inteiro por quem liga e manda mensagem para negócios locais. O desenho parte de uma bancada de trabalho: a lateral é a parte mais funda, as listas são folhas com réguas de livro-caixa e a nota de cada lead aparece carimbada como uma etiqueta. Esse é o único ponto de ousadia; o resto é quieto.

## Cores

Os dois temas (o cliente escolhe na Identidade visual) usam camadas, não preto puro nem branco puro no fundo.

| Papel | Escuro (grafite) | Claro (papel) |
|---|---|---|
| Lateral | `#121416` | `#e6e8e2` |
| Fundo | `#191b1e` | `#f2f3ef` |
| Folha (listas, painel) | `#202326` | `#ffffff` |
| Linha | `#2b2f33` | `#dde0d9` |
| Texto | `#ecede9` | `#1a1f1c` |
| Texto secundário | `#a8ada9` | `#535a55` |
| Cor principal de fábrica | `#4fb7be` | `#0e6b73` (azul-petróleo) |

A cor principal é do cliente e aparece só em ação e seleção. Temperatura (quente, morno, frio), ganho/perda e WhatsApp têm cores próprias e não mudam por cliente.

## Tipografia

- **Fira Sans** (400–700) no texto: humanista, boa de ler em 13–14 px, com números tabulares.
- **Bitter** (serifa de bloco) em títulos de página, nomes no painel, nota grande, KPIs e etiquetas de nota. Dá a cara de ficha impressa.
- As duas vêm em `web/public/fonts` (licença OFL) e funcionam sem internet. Se o cliente escolher outra fonte, títulos e números passam a usar a fonte dele.

## Componentes

- **Etiqueta da nota:** número em Bitter dentro de uma etiqueta na cor da temperatura, com fundo suave e contorno.
- **Listas:** folha com borda fina e sombra de 1 px; linhas de 66 px; hover levemente mais claro.
- **Chips:** pílulas com um ponto de cor na frente, sem fundo gritante.
- **Botões:** folha com sombra de 1 px; o principal tem uma sombra interna embaixo, como uma tecla.
- **Avatares:** um tom sóbrio por vendedor, sempre o mesmo para o mesmo nome.
- **Lateral:** item ativo com fundo suave da cor principal (escuro) ou folha branca (claro).

## Regras

- Nada de rótulos em caixa alta, gradientes decorativos ou cartões iguais para tudo.
- Movimento só quando responde a uma ação (abrir o painel, barras da conta da nota).
- Corpo de texto em 14 px; nada abaixo de 11,5 px.
