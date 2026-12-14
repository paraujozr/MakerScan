# MakerScan

[Abrir o aplicativo oficial](https://makerscan.pages.dev/) · [Instalar no celular ou computador](README.md#instalar-como-aplicativo)

## Instalação local independente para Windows x64

Abra INICIAR.cmd no pacote Windows ou execute python server.py na pasta do repositório. No primeiro acesso a uma base vazia, cadastre o administrador. Mantenha o servidor aberto durante o expediente.

No PC, use http://127.0.0.1:4873. Para compartilhar esse banco, execute também INICIAR-REDE.cmd no mesmo usuário do Windows. O modo rede requer OpenSSL no PATH ou Git para Windows. Mantenha o PC ligado e use o endereço HTTPS exibido no celular, conectado ao mesmo Wi-Fi. Se o IP mudar, reinicie o modo rede.

Instale no celular o certificado público %LOCALAPPDATA%\MakerScan\tls\MakerScan-Lab.crt por um canal confiável. No iOS, ative a confiança total para esse certificado nas configurações. As chaves .key ficam exclusivamente no PC. O firewall do balcão precisa permitir TCP 4874 para a sub-rede local. Cada aparelho inicia sua própria sessão.

Com o modo rede ativo, o primeiro acesso do servidor ao banco em cada dia gera uma cópia SQLite verificada em %LOCALAPPDATA%\MakerScan\backups. Copie os backups também para outro disco. Para restaurar, encerre os dois servidores, guarde a pasta atual e coloque a cópia escolhida como laboratorio.db em uma pasta MakerScan limpa antes de reabrir.

## Operação de balcão

1. Em Inventário, confira os itens, escolha controle individual ou por quantidade e cadastre o código usando o leitor, a câmera, a digitação ou “Gerar código”.
2. No painel, abra “Novo empréstimo”. Busque o RM ou preencha os dados de um novo aluno. Escaneie as ferramentas, confira e confirme.
3. No card, abra “Registrar devolução”, leia cada item que voltou e confirme. Se houver avaria, informe a quantidade com avaria para encaminhá-lo à manutenção. Para encerrar a conferência com itens faltantes, marque a opção correspondente. O card indicará os itens pendentes. A conclusão fica disponível pelo filtro Concluído e no histórico.
4. Em Histórico, pesquise nome, RM, patrimônio, ferramenta ou operador. O CSV respeita os filtros. Administradores podem criar operadores e corrigir ferramentas livres, informando o motivo.

## Montagem do leitor

Use ESP32 DevKit clássico WROOM-32 e RC522 em SPI. Desligue o USB para fazer a ligação. Pinos de outras variantes ESP32 podem diferir.

| RC522 | ESP32 |
|---|---|
| 3.3V | 3V3 |
| GND | GND |
| SDA / SS | GPIO 21 |
| SCK | GPIO 18 |
| MOSI | GPIO 23 |
| MISO | GPIO 19 |
| RST | GPIO 22 |
| IRQ | livre |

Na Arduino IDE, instale o suporte ESP32 da Espressif e a biblioteca MFRC522 de GithubCommunity. Abra firmware/MakerScan/MakerScan.ino, selecione a placa e a porta e envie. Feche o monitor serial. No MakerScan real, clique em “Conectar serial” e selecione a porta. A permissão do navegador exige uma escolha manual. O leitor envia eventos JSON por linha a 115200 baud. O banco usa o horário do computador. Use NTAG213 de 13,56 MHz e etiqueta on-metal para colagem direta no metal. Confira a leitura na peça antes de etiquetar o lote.

## Validação local

Execute runtime\python.exe -m unittest discover -s tests para validar as regras de circulação com banco temporário. A validação física requer placa, etiqueta e ferramenta. O registro da movimentação exige leitura no balcão.

## Referências visuais

FIAP (https://www.fiap.com.br/) e o briefing do laboratório. Logos fornecidas pela equipe. A entrada dos cards, o realce dos controles e o pulso de leitura são animações próprias. A preferência de movimento reduzido do Windows é respeitada.


## Celular na rede local do balcão

Abra o endereço HTTPS da rede com o certificado confiável. No Android, use “Instalar aplicativo” ou “Adicionar à tela inicial” no Chrome. No iPhone, abra no Safari e use Compartilhar → Adicionar à Tela de Início. O atalho usa o endereço do balcão e precisa de conexão com ele para operar.

Toque em Ler etiqueta no painel ou no inventário. Autorize a câmera, enquadre o QR ou código de barras e escolha o cadastro, a retirada ou a devolução do aluno. Confira as quantidades antes de confirmar. Na devolução, informe as unidades com avaria para habilitar a foto opcional por item. A imagem fica disponível em Histórico → Ver foto.
