# Jarvis para o Claude

Um companheiro que flutua na tela do Windows ou do Mac e reage à voz do Claude durante as chamadas de voz do Claude Code (`/voice call`).

| Esfera do Jarvis | Rosto do Claude |
|---|---|
| ![Esfera holográfica azul com anéis e partículas](docs/esfera.png) | ![Robozinho branco e azul com olhos grandes](docs/rosto.png) |
| Anéis e partículas que pulsam com a voz | Olha em volta, pisca e mexe a boca enquanto fala |

- A janela é transparente, fica por cima das outras e deixa os cliques passarem.
- Aparece quando sai som e some depois de 12 segundos de silêncio.
- Pode abrir sozinho quando a chamada começa e fecha quando ela termina.

## O que você precisa

Para Mac, veja [No Mac](#no-mac).

- **Windows 11**
- **[Node.js](https://nodejs.org)** 22.12 ou mais novo
- **[Git](https://git-scm.com/download/win)**, para baixar o projeto
- **Claude Code** com chamadas de voz (`/voice call`)

Não precisa instalar compilador: o projeto usa o de C# que já vem no Windows.

## Instalar

Abra o PowerShell na pasta onde quer guardar o projeto e rode, uma linha por vez:

```powershell
git clone https://github.com/GabriellCabrall/jarvis-claude.git
cd jarvis-claude
npm install
npm run setup
```

- `npm install` baixa as bibliotecas.
- `npm run setup` baixa o Electron, que é a janela do programa, e monta os dois programas da pasta `audio`.

Para conferir se deu certo, sem precisar de chamada:

```powershell
npm run demo
```

A esfera deve aparecer no canto inferior direito e falar uma frase com a voz do Windows. Depois, a demonstração fecha sozinha.

## Abrir sozinho nas chamadas

O **vigia** é um programa pequeno, sem janela, que inicia junto com o Claude Code. Quando você começa uma chamada, ele abre o Jarvis. Para ligar:

```powershell
npm run vigia:ligar
```

Depois, abra uma sessão nova do Claude Code e use `/voice call`.

- O comando acrescenta um gancho `SessionStart` ao `settings.json` do Claude Code e guarda uma cópia do arquivo anterior em `settings.json.antes-do-jarvis`.
- O vigia usa cerca de 22 MB de memória e se encerra um minuto depois que não há mais nenhum Claude Code aberto.
- Se mudar a pasta do projeto de lugar, rode o comando de novo.
- Para desligar: `npm run vigia:desligar`.

## No Mac

> **Em teste:** esta versão compila e reconhece uma chamada simulada em um Mac do GitHub, mas ainda não foi testada em uma chamada de voz de verdade.

Você precisa de:

- **macOS 14.2** ou mais novo
- **[Node.js](https://nodejs.org)** 22.12 ou mais novo
- **Ferramentas da Apple**, que incluem o Git e o compilador: rode `xcode-select --install` no Terminal e espere terminar. Se disser que já estão instaladas, tudo bem
- **Claude Code** com chamadas de voz (`/voice call`)

No Terminal, uma linha por vez:

```bash
cd ~
git clone https://github.com/GabriellCabrall/jarvis-claude.git
cd jarvis-claude
npm install
npm run setup
npm run demo
```

Na primeira vez, o Mac pergunta se o **Electron** pode gravar o áudio do sistema. Permita e rode `npm run demo` de novo: a esfera deve aparecer, falar uma frase e se mexer com a voz. O Jarvis só mede o volume, mas o Mac usa essa mesma permissão para tudo.

Para abrir sozinho nas chamadas, rode `npm run vigia:ligar` e abra uma sessão nova do Claude Code. Para abrir na mão, use `npm start`.

O que muda em relação ao Windows:

- O anel azul fica na **barra de menus**, no alto da tela. Clique nele para abrir o menu e, por exemplo, trocar a esfera pelo "Rosto do Claude".
- Para mover, segure **Command (⌘)** em vez de Ctrl.
- Guarde o projeto na sua pasta pessoal, como acima. Em Documentos ou na Mesa, o Mac pede outra permissão.

Se a janela aparece mas não se mexe com a voz, abra Ajustes do Sistema > Privacidade e Segurança > Gravação de Tela e do Áudio do Sistema e ligue o Electron.

Para pedir ajuda com um problema, mande um print, o arquivo `jarvis.log` da pasta do projeto e o resultado de `./audio/JarvisMac list`, rodado durante uma chamada.

## Usar

Sem o vigia, abra com dois cliques em `Abrir Jarvis.cmd`.

O controle fica no **anel azul da bandeja**, perto do relógio. Se ele não aparecer, clique na setinha `^`.

| Para | Faça |
|---|---|
| Mover | Segure **Ctrl** com o mouse em cima, arraste e solte. Ou clique no anel e arraste |
| Trocar o visual | Botão direito, "Esfera do Jarvis" ou "Rosto do Claude" |
| Trocar a cor | Botão direito, "Cor da esfera" ou "Cor do rosto": azul, verde, amarelo ou vermelho |
| Voltar ao lugar original | Botão direito, "Voltar para o canto" |
| Não sumir no silêncio | Botão direito, "Manter visível durante a chamada" |
| Ver e ouvir uma demonstração | Botão direito, "Demonstração com voz" |
| Reagir a música e outros sons | Botão direito, "Reagir a todo o som do PC" |
| Fechar | Botão direito, "Fechar o Jarvis" |

O visual, as cores e a posição escolhidos ficam salvos.

## Se algo não funcionar

- **Nada aparece na chamada:** a janela só surge quando sai som. Veja se o anel está na bandeja; se não estiver, abra o `Abrir Jarvis.cmd`.
- **O Jarvis não abre sozinho:** rode `npm run vigia:ligar` e abra uma sessão nova do Claude Code.
- **"Falta o JarvisVigia.exe" ou "falta audio/ClaudeAudio.exe":** rode `npm run setup`.
- **O `setup` falha ao substituir um arquivo:** feche o Jarvis e todas as sessões do Claude Code, espere um minuto e tente de novo.

## Quanto usa

Medido em um PC com RTX 5060: cerca de 210 MB de memória e 4% do processador com a esfera ou o rosto na tela.

## Privacidade

O leitor de áudio mede só o volume e o espectro do som que sai do `claude.exe`, em memória. Não grava áudio, não usa o microfone e não envia nada pela internet. A opção "Reagir a todo o som do PC" mede o som do computador inteiro, do mesmo jeito.

Para o arraste com Ctrl funcionar, ele também verifica se a tecla Ctrl e o botão principal do mouse estão apertados. Nenhuma outra tecla é lida, e nada disso é guardado.

## Desinstalar

Rode `npm run vigia:desligar`, feche o Jarvis pela bandeja e apague a pasta do projeto.

## Como é feito

| Arquivo | O que faz |
|---|---|
| `main.js` | janela, bandeja, posição e início do leitor de áudio (Electron) |
| `sphere.js` | esfera (Three.js), sinal de voz e troca de visual |
| `cores.js` | esquemas de cores da esfera e do rosto |
| `face.js` | robô, desenhado por fórmulas na placa de vídeo |
| `audio/ClaudeAudio.cs` | mede o som do Claude (process loopback do WASAPI) |
| `audio/JarvisVigia.cs` | vigia: abre o Jarvis quando uma chamada começa |
| `audio/mac/main.swift` | leitor de áudio e vigia do Mac (Core Audio taps) |
| `scripts/build-audio.mjs` | monta os programas da pasta `audio` |
| `scripts/abrir.mjs` | abre o Jarvis no Windows e no Mac |
| `scripts/vigia.mjs` | liga e desliga o vigia no Claude Code |

O vigia reconhece a chamada pelo processo `--voice-call-helper` do Claude Code. É um detalhe interno, que pode mudar em versões futuras.
