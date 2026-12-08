# MakerScan para Windows x64

Extraia a pasta inteira. Abra DEMONSTRACAO.cmd para conhecer o balcão. O acesso da demonstração já aparece preenchido. Abra INICIAR.cmd para usar o inventário real e criar o primeiro administrador. O pacote inclui Python para Windows. Mantenha a janela do servidor aberta durante o expediente. Feche-a ao terminar.

O aplicativo funciona no navegador do computador. Para o leitor use Edge ou Chrome. Endereço local do laboratório: http://127.0.0.1:4873. Demonstração: http://127.0.0.1:4874. A instalação atende um computador de balcão. Cada computador possui banco próprio. Para fazer backup, feche o servidor e copie a pasta %LOCALAPPDATA%\MakerScan para seu destino de backup.

## Operação de balcão

1. Em Inventário, cadastre um exemplar de cada ferramenta, informe seu patrimônio e aproxime a etiqueta. Na demonstração, escolha “Nova etiqueta” e clique em “Simular leitura”.
2. No painel, abra “Novo empréstimo”. Busque o RM ou preencha os dados de um novo aluno. Escaneie as ferramentas, confira e confirme.
3. No card, abra “Registrar devolução”, leia cada item que voltou e confirme. Se houver avaria, marque a caixa do item para encaminhá-lo à manutenção. Para encerrar a conferência com itens faltantes, marque a opção correspondente. O card indicará os itens pendentes. A conclusão fica disponível pelo filtro Concluído e no histórico.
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

Na Arduino IDE, instale o suporte ESP32 da Espressif e a biblioteca MFRC522 de GithubCommunity. Abra firmware/MakerScan/MakerScan.ino, selecione a placa e a porta e envie. Feche o monitor serial. No MakerScan real, clique em “Conectar USB” e selecione a porta. A permissão do navegador exige uma escolha manual. O leitor envia eventos JSON por linha a 115200 baud. O banco usa o horário do computador. Use NTAG213 de 13,56 MHz e etiqueta on-metal para colagem direta no metal. Confira a leitura na peça antes de etiquetar o lote.

## Validação local

Execute runtime\python.exe -m unittest discover -s tests para validar as regras de circulação com banco temporário. A validação física requer placa, etiqueta e ferramenta. O registro da movimentação exige leitura no balcão.

## Referências visuais

FIAP (https://www.fiap.com.br/) e o briefing do laboratório. Logos fornecidas pela equipe. A entrada dos cards, o realce dos controles e o pulso de leitura são animações próprias. A preferência de movimento reduzido do Windows é respeitada.

