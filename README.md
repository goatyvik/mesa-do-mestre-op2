# Mesa do Mestre · Ordem Paranormal

Ferramenta de mestre: fichas de ameaça editáveis em tela cheia (Sangue, Morte, Conhecimento, Energia, Medo e Alheios), NPCs e links de fichas dos jogadores.

- Os dados ficam salvos no navegador (localStorage). Use **Backup → Exportar** de vez em quando.
- Cada ficha de ameaça pode ser baixada como **PDF editável** já preenchido.

## Publicar no GitHub Pages
1. Crie um repositório novo no GitHub e envie **todos os arquivos desta pasta** (o `index.html` precisa ficar na raiz).
2. Em **Settings → Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Em alguns minutos o site abre em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

## Créditos
Fichas de ameaça por **@riaodmdlart** (https://twitter.com/riaodmdlart). Projeto de fã, sem fins lucrativos.
Ordem Paranormal © Rafael Lange / Jambô Editora.

---

## Mesa VTT online (multiplayer com Supabase)

Abra **`vtt/index.html`** (aba "Mesa VTT" no topo do site). O site original (ameaças, NPCs, fichas) **não foi alterado** — só ganhou o link da aba. Tudo continua estático e funciona no GitHub Pages (sem Node).

### Configurar o Supabase (uma vez)
1. **Authentication → Sign In / Providers → habilite _Allow anonymous sign-ins_** (jogadores entram sem cadastro).
2. **SQL Editor →** cole todo o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e execute (pode rodar de novo sem problemas). Ele cria tabelas, RLS, funções, Realtime e o bucket de mídia `vtt-media`.
3. (Recomendado) **Realtime → Settings → desative _Allow public access_**, para aceitar só canais privados (os do VTT já são).
4. As credenciais ficam em [`vtt/config.js`](vtt/config.js). Lá só vão a URL do projeto e a chave **Publishable**; nunca use secret/service_role no front.
5. Publique a pasta inteira no GitHub Pages como antes.

### Como funciona
| Papel | O que pode |
|---|---|
| **Mestre** (quem cria a mesa) | Tudo: cenas, mapa, grade, banners, tokens (inclusive ocultos), cinemáticas, promover/remover pessoas |
| **Jogador** | Mover **apenas** os tokens que o Mestre atribuiu a ele; acompanhar a câmera ou soltar a câmera |
| **Espectador** (padrão de quem entra com o código) | Só assiste: cena, tokens, zoom e câmera do Mestre em tempo real |

- **Criar mesa** gera um código de 6 letras; o botão do código copia o link de convite (`vtt/index.html#CÓDIGO`).
- **Banner de cena**: ao abrir uma cena, o banner aparece para todos e se dissolve quando mapa e tokens terminam de carregar (mínimo ~1,5 s na tela). A janela de upload recomenda **1920×1080 (16:9)** e avisa se a imagem for pequena, pesada ou de outra proporção.
- **Cinemática**: o Mestre envia um vídeo (MP4/WebM até 50 MB, ou link direto .mp4/.webm) e clica em **Exibir**; uma janela abre para todos, com play/pausa/seek do Mestre refletidos nos jogadores e correção de deriva a cada 4 s. Quem entra no meio recebe a cinemática já no ponto certo. Se o navegador bloquear o som, aparece um botão "toque para ativar".
- Reabra uma mesa pelo lobby em **Minhas mesas** (a identidade é anônima e fica salva no navegador — o Mestre deve usar sempre o mesmo navegador/dispositivo).

### Realtime: o que usa o quê
| Funcionalidade | Mecanismo | Por quê |
|---|---|---|
| Cena ativa, criar/editar/excluir cenas e tokens, posição final do token, papéis | **Postgres Changes** | precisa persistir e respeitar RLS (tokens ocultos nem chegam ao espectador) |
| Câmera (pan/zoom), arrasto ao vivo do token, controle da cinemática, relógio | **Broadcast** (canal privado `vtt:<id>:ctl`, só o Mestre envia) | alta frequência e efêmero |
| Quem está conectado, ping de relógio | **Presence/Broadcast** (`vtt:<id>:pres`, qualquer membro) | efêmero |

### Segurança (resumo)
- RLS em todas as tabelas; escrita de cenas/tokens/cinemáticas/sessão só passa para o Mestre da sessão; `GRANT` por coluna impede trocar dono/código/sessão.
- Espectadores **não recebem** tokens ocultos, cenas futuras nem a biblioteca de cinemáticas (RLS de leitura).
- Criar/entrar na mesa, mudar papéis, remover pessoas e mover token próprio passam por funções `SECURITY DEFINER` que validam quem chama.
- Canais Realtime **privados** com policies em `realtime.messages` — um espectador não consegue enviar câmera/cinemática falsa.
- Upload só na pasta da própria sessão e só pelo Mestre (policy de Storage); o bucket é público para leitura (URLs com UUID).

### Limites atuais
Camada de desenho, iniciativa e réguas do simple-vtt original ainda não foram portadas. A sincronia da cinemática é de ~décimos de segundo (vídeo em dispositivos diferentes nunca é frame‑perfeito).
