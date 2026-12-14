# MakerScan

**Gestão de ferramentas, empréstimos e devoluções para o Maker Lab.**

Quem está com a furadeira? Quantos martelos ainda podem sair? O que voltou com avaria? O MakerScan reúne essas respostas no painel do laboratório. Cada empréstimo vincula as ferramentas ao RM do aluno, ao operador e ao prazo de devolução.

**[Abrir o MakerScan](https://makerscan.pages.dev/)**

## Instalar como aplicativo

O MakerScan é um aplicativo web progressivo (PWA). Abra o link oficial no dispositivo e siga o caminho do seu navegador.

- **iPhone e iPad** — No Safari, toque em Compartilhar → Adicionar à Tela de Início. Se aparecer, ative Abrir como App da Web e confirme.
- **Android** — No Chrome, abra o menu ⋮ e escolha Instalar aplicativo ou Adicionar à tela inicial.
- **Computador** — No Chrome ou Edge, use a opção de instalação na barra de endereço ou no menu do navegador, quando disponível.

O ícone abre o MakerScan em uma janela própria. Use a mesma conta no celular e no computador para consultar o estoque compartilhado. As movimentações exigem internet e funcionam com o computador do balcão desligado. Para carregar uma nova versão publicada, reabra ou atualize o aplicativo.

No celular, toque em **Ler etiqueta** para localizar o item e iniciar uma retirada ou devolução. Se houver avaria, informe a quantidade e anexe uma foto. A equipe pode consultar a imagem no histórico.

## Gestão e relatórios

Em **Gestão**, confira o saldo disponível, os empréstimos em atraso e os itens mais retirados por período. Administradores podem enviar unidades para manutenção e liberar reparos parciais. O histórico registra a quantidade, o motivo e o responsável.

Em **Inventário → Baixar Excel**, o sistema preenche o modelo de LINS com os cadastros ativos no momento do download. O arquivo contém as abas Inventário, Resumo e Listas. A quantidade representa o total cadastrado, incluindo as unidades emprestadas. Para acompanhar entradas, saídas e devoluções por período, use o CSV do Histórico.

## Do inventário à devolução

| Controle | Quando usar | Como funciona |
| --- | --- | --- |
| **Individual** | Uma furadeira com patrimônio próprio | Cada equipamento tem código exclusivo. A mesma unidade só pode sair de novo depois da devolução. |
| **Por quantidade** | Seis martelos iguais | Um código identifica o lote. Cada leitura acrescenta uma unidade à conferência. Também dá para digitar a quantidade. |

1. **Cadastre** a ferramenta em **Inventário**. Informe patrimônio, código, tipo de controle e quantidade. Itens com o mesmo nome, categoria e tipo de controle aparecem juntos, com acesso a cada cadastro.
2. **Registre a retirada** em **Novo empréstimo**. Informe o RM, confira os dados do aluno e defina o prazo. Leia os códigos e confirme. O sistema bloqueia retiradas acima do saldo disponível.
3. **Confira a devolução** no cartão do aluno. Informe quantas unidades voltaram e quantas vieram com avaria. As avariadas ficam fora do saldo disponível. O restante continua em aberto no cartão.
4. **Consulte o histórico** por aluno, patrimônio, operador, período ou movimento. A exportação em CSV respeita os filtros aplicados.

## Central de Etiquetas

Use **Gerar código** no cadastro ou leia uma etiqueta existente. Em **Etiquetas**, selecione ferramentas e quantidades, escolha QR Code ou Code 128 e personalize o cabeçalho, patrimônio e local. Imprima em A4 com escala de 100%. A opção **Reimprimir último lote** recupera a seleção salva naquele navegador.

## Organização do estoque

Use os filtros de categoria, localização e situação. Itens sem estoque permanecem no inventário. Itens marcados como **A conferir** precisam de revisão em **Editar cadastro** antes da retirada. Registros em manutenção ficam fora do saldo disponível.

## Leitura de etiquetas

- **Leitor USB em modo teclado** — selecione o campo de código e faça a leitura com sufixo Enter. Na conferência, leituras consecutivas somam unidades do lote.
- **Câmera** — toque em **Câmera**, permita o acesso e enquadre o QR Code ou código de barras. A captura termina após a leitura. Abra a câmera novamente para ler outro código.
- **Digitação** — informe o código no mesmo campo e pressione Enter.
- **RFID via serial** — a versão de balcão também aceita o leitor ESP32 com RC522. Consulte o [firmware](firmware/MakerScan/MakerScan.ino) e o [esquema de ligação](LEIA-ME.md#montagem-do-leitor).

## Executar uma instalação local independente

A instalação local usa outra base de dados. Para trabalhar com o estoque compartilhado, use o link oficial.

Na raiz do repositório, rode `python server.py` com Python 3.10 ou superior. O aplicativo abre em [127.0.0.1:4873](http://127.0.0.1:4873/). O pacote Windows também pode ser iniciado pelo arquivo `INICIAR.cmd`.

No primeiro acesso ao laboratório, crie o administrador. Em **Equipe**, cadastre os operadores. Cada computador mantém seu próprio banco SQLite. Para fazer backup no Windows, encerre o servidor e copie a pasta `%LOCALAPPDATA%\MakerScan`.

## Desenvolvimento e testes

A versão online usa Cloudflare Pages, Workers e D1. O [Worker](worker.mjs) verifica sessões e permissões, grava movimentações em lote e rejeita conflitos de estoque. O navegador gera o Excel a partir de um modelo vazio. Os dados de estoque são carregados após o login.

Com Node.js compatível com a CLI da Cloudflare, execute `npm ci` e `npm run build`. Para testar o Worker no emulador com uma cópia privada da base de referência, execute `node test_cloud.mjs caminho/0001_lins.sql`. O teste usa um D1 temporário.

A [interface do balcão](public/) conversa com o [servidor Python](server.py), que valida permissões e grava as movimentações em transações SQLite. A leitura pela câmera usa [ZXing](docs/ZXing-LICENSE.txt).

Execute `python -m unittest -v` na raiz para testar o estoque em bancos temporários. A suíte cobre retiradas simultâneas, devoluções parciais, avarias, duplicidades, baixas e quantidades inválidas.

---

Desenvolvido por [Pedro · @paraujozr](https://github.com/paraujozr).
