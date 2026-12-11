# MakerScan

**Gestão de ferramentas, empréstimos e devoluções para o Maker Lab.**

Quem está com a furadeira? Quantos martelos ainda podem sair? O que voltou com avaria? O MakerScan reúne essas respostas no painel do laboratório. Cada empréstimo vincula as ferramentas ao RM do aluno, ao operador e ao prazo de devolução.

**[Abrir a demonstração](https://paraujozr.github.io/MakerScan/)** · [Executar no balcão](#executar-no-balcão) · [Testar o estoque](#o-teste-dos-seis-martelos)

Na demo, clique em **Entrar** com os campos preenchidos. Use dados fictícios. Cada navegador guarda os próprios registros de teste.

![Painel do MakerScan com um empréstimo com avaria, um concluído e outro em andamento](assets/painel.png)

## Do inventário à devolução

| Controle | Quando usar | Como funciona |
| --- | --- | --- |
| **Individual** | Uma furadeira com patrimônio próprio | Cada equipamento tem código exclusivo. A mesma unidade só pode sair de novo depois da devolução. |
| **Por quantidade** | Seis martelos iguais | Um código identifica o lote. Cada leitura acrescenta uma unidade à conferência. Também dá para digitar a quantidade. |

1. **Cadastre** a ferramenta em **Inventário**. Informe patrimônio, código, tipo de controle e quantidade. Itens com o mesmo nome, categoria e tipo de controle aparecem juntos, com acesso a cada cadastro.
2. **Registre a retirada** em **Novo empréstimo**. Informe o RM, confira os dados do aluno e defina o prazo. Leia os códigos e confirme. O sistema bloqueia retiradas acima do saldo disponível.
3. **Confira a devolução** no cartão do aluno. Informe quantas unidades voltaram e quantas vieram com avaria. As avariadas ficam fora do saldo disponível. O restante continua em aberto no cartão.
4. **Consulte o histórico** por aluno, patrimônio, operador, período ou movimento. A exportação em CSV respeita os filtros aplicados.

## O teste dos seis martelos

Para reproduzir na demo, cadastre **Martelo** com controle **Por quantidade**, código `MART-6` e total **6**. Use o mesmo código nas retiradas e devoluções.

| Operação | Disponíveis | Emprestados |
| --- | ---: | ---: |
| Cadastrar o lote | 6 | 0 |
| Retirar os seis | 0 | 6 |
| Tentar retirar mais um — operação bloqueada | 0 | 6 |
| Devolver cinco | 5 | 1 |
| Devolver o último | 6 | 0 |

**E se houver avaria?** Em uma nova retirada de quatro martelos, devolva três e marque dois com avaria. O inventário passa a mostrar **3 disponíveis, 1 emprestado e 2 avariados**. O cartão indica qual aluno ainda precisa devolver a unidade restante.

## Leitura de etiquetas

- **Leitor USB em modo teclado** — selecione o campo de código e faça a leitura com sufixo Enter. Na conferência, leituras consecutivas somam unidades do lote.
- **Câmera** — toque em **Câmera**, permita o acesso e enquadre o QR Code ou código de barras. A captura termina após a leitura. Abra a câmera novamente para ler outro código.
- **Digitação** — informe o código no mesmo campo e pressione Enter.
- **RFID via serial** — a versão de balcão também aceita o leitor ESP32 com RC522. Consulte o [firmware](firmware/MakerScan/MakerScan.ino) e o [esquema de ligação](LEIA-ME.md#montagem-do-leitor).

## Executar no balcão

Com **Python 3.10 ou superior**, abra o terminal na raiz do repositório e execute um dos comandos abaixo. O servidor usa a biblioteca padrão do Python e abre o navegador automaticamente.

| Ambiente | Comando | Endereço |
| --- | --- | --- |
| Laboratório | `python server.py` | [Porta 4873](http://127.0.0.1:4873/) |
| Demonstração local com banco separado | `python server.py --demo` | [Porta 4874](http://127.0.0.1:4874/) |

No primeiro acesso ao laboratório, crie o administrador. Em **Equipe**, cadastre os operadores. Cada computador mantém seu próprio banco SQLite. Para fazer backup no Windows, encerre o servidor e copie a pasta `%LOCALAPPDATA%\MakerScan`.

## Desenvolvimento e testes

A [demo do GitHub Pages](docs/) usa armazenamento local do navegador. A [interface do balcão](public/) conversa com o [servidor Python](server.py), que valida permissões e grava as movimentações em transações SQLite. A leitura pela câmera usa [ZXing](docs/ZXing-LICENSE.txt).

Execute `python -m unittest -v` na raiz para testar o estoque em bancos temporários. A suíte cobre retiradas simultâneas, devoluções parciais, avarias, duplicidades, baixas e quantidades inválidas.

Os testes de navegador usam entradas de teclado e vídeo simulado com QR Code. A validação física com o C3Tech LB-100BK e a câmera do celular faz parte dos testes no Maker Lab.

---

Desenvolvido por [Pedro · @paraujozr](https://github.com/paraujozr).
