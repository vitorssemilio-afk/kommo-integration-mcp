# kommo-integration-mcp

Servidor MCP que fecha o loop entre o **Mapeador de Funil** (a IA que desenha o
funil) e o **Kommo CRM**: você valida o funil gerado e, com aprovação
explícita, uma IA cria o pipeline, as etapas e os campos personalizados
diretamente no Kommo — sem trabalho manual na interface do CRM.

## Fluxo

1. O Mapeador de Funil gera um JSON no formato descrito abaixo.
2. Você (ou a IA, via `validate_funnel`/`preview_funnel`) revisa etapas e campos.
3. Com o JSON aprovado, `create_funnel` (com `confirm: true`) cria tudo no Kommo.

## Ferramentas MCP expostas

| Ferramenta | O que faz | Grava no Kommo? |
|---|---|---|
| `validate_funnel` | Valida o JSON do funil contra o schema, retorna erros/avisos | Não |
| `preview_funnel` | Gera um resumo legível do que será criado | Não |
| `list_pipelines` | Lista funis já existentes na conta (evita duplicar) | Não |
| `list_custom_fields` | Lista campos personalizados já existentes por entidade | Não |
| `create_funnel` | Cria o pipeline + etapas + campos personalizados. Exige `confirm: true` | **Sim** |

## Formato do funil (contrato de entrada)

```jsonc
{
  "name": "Funil de Vendas - Novos Clientes",
  "stages": [
    { "name": "Novo lead", "color": "#99ccff" },
    { "name": "Contato realizado" },
    { "name": "Proposta enviada" }
  ],
  "fields": [
    {
      "name": "Origem do lead",
      "type": "select",
      "entity": "leads",
      "required": true,
      "options": ["Site", "Indicação", "Anúncio pago"]
    }
  ]
}
```

Veja um exemplo completo em [`examples/funnel.example.json`](examples/funnel.example.json).

Notas:
- O Kommo sempre cria automaticamente a etapa "Entrada de leads" no início e
  "Ganho"/"Perdido" no fim de todo pipeline — declare só as etapas intermediárias.
- `color` é opcional (hex, ex: `#99ccff`); se omitido o Kommo usa uma cor padrão.
- Tipos de campo suportados: `text`, `textarea`, `numeric`, `checkbox`, `select`,
  `multiselect`, `date`, `url`, `radiobutton`. `select`/`multiselect`/`radiobutton`
  exigem `options`.
- `entity` define onde o campo aparece: `leads` (padrão), `contacts`, `companies`
  ou `customers`.

## Setup

### 1. Gerar o token do Kommo

No Kommo: **Configurações → Integrações → sua integração → "Token de longa
duração"**. Copie o subdomínio da conta (ex: `minhaempresa.kommo.com` →
subdomínio `minhaempresa`).

### 2. Instalar e buildar

```bash
npm install
npm run build
```

### 3. Configurar variáveis de ambiente

```bash
cp .env.example .env
# edite .env com KOMMO_SUBDOMAIN e KOMMO_ACCESS_TOKEN
```

### 4. Registrar o servidor MCP no Claude

No `claude_desktop_config.json` (ou config equivalente do Claude Code):

```json
{
  "mcpServers": {
    "kommo-integration": {
      "command": "node",
      "args": ["/caminho/absoluto/para/kommo-integration-mcp/dist/index.js"],
      "env": {
        "KOMMO_SUBDOMAIN": "minhaempresa",
        "KOMMO_ACCESS_TOKEN": "seu-token-aqui"
      }
    }
  }
}
```

Reinicie o Claude Desktop/Code. As ferramentas `validate_funnel`,
`preview_funnel`, `list_pipelines`, `list_custom_fields` e `create_funnel`
ficam disponíveis na conversa.

## Desenvolvimento

```bash
npm run dev         # roda via tsx sem build
npm run typecheck    # checagem de tipos
npm run build         # compila para dist/
```

## Segurança

- `create_funnel` só executa se o parâmetro `confirm` vier `true` — trate isso
  como o "sim, pode criar" do humano que validou o funil.
- O token de longa duração dá acesso total à conta Kommo conforme as
  permissões da integração; trate `.env` como segredo (já está no
  `.gitignore`).
