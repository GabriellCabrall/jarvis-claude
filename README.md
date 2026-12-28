# Jarvis para o Claude

Um companheiro que flutua na tela do Windows e reage à voz do Claude durante as chamadas de voz do Claude Code (`/voice call`).

- **Esfera do Jarvis:** esfera holográfica azul, com anéis e partículas que pulsam com a voz.
- **Rosto do Claude:** um robozinho branco e azul que olha em volta, pisca e mexe a boca enquanto fala.

A janela é transparente, fica por cima das outras e deixa os cliques passarem. Ela aparece quando sai som e some depois de 12 segundos de silêncio. O programa fecha quando a chamada termina.

## Instalar

Precisa de Windows 11 e Node 22.12 ou mais novo.

```
npm install
npm run setup
```

O `setup` baixa o Electron e compila os dois programas de `audio/` com o compilador C# que já vem no Windows.

## Usar

- **Abrir:** dois cliques em `Abrir Jarvis.cmd`.
- **Ver sem chamada:** `npm run demo`, com voz simulada.
- **Mover:** clique no anel azul da bandeja, arraste e solte.
- **Trocar entre esfera e rosto, ou fechar:** botão direito no anel azul da bandeja.

### Abrir sozinho nas chamadas

O `JarvisVigia.exe` percebe o começo de uma chamada e abre o Jarvis. Para ele iniciar junto com o Claude Code, acrescente ao `settings.json` do Claude Code, com o caminho da sua pasta:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "\"C:/caminho/jarvis-claude/audio/JarvisVigia.exe\" start", "timeout": 10 }] }
    ]
  }
}
```

## Privacidade

O leitor de áudio mede só o volume e o espectro do som que sai do `claude.exe`, em memória. Não grava áudio, não usa o microfone e não envia nada pela internet. A opção "Reagir a todo o som do PC" mede o som do computador inteiro, do mesmo jeito.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `main.js` | janela, bandeja, posição e início do leitor de áudio |
| `sphere.js` | esfera, sinal de voz e troca de modo |
| `face.js` | robô, desenhado por fórmulas na placa de vídeo |
| `audio/ClaudeAudio.cs` | mede o som do Claude (process loopback do WASAPI) |
| `audio/JarvisVigia.cs` | abre o Jarvis quando uma chamada começa |

O vigia reconhece a chamada pelo processo `--voice-call-helper` do Claude Code, um detalhe interno que pode mudar em versões futuras.
