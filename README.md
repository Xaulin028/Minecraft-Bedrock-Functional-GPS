# Coptaine's Minimap + GPS — 1.1.16

[Português](#português) · [English](#english)

## Português

Este projeto reúne um minimapa com imagem fixa e um GPS que calcula caminhos pelas ruas cadastradas. A imagem do mapa se move conforme o jogador anda. O GPS seleciona as ruas do trajeto e desenha a linha sobre o minimapa.

O preparo das ruas e a geração do addon são feitos no computador com Python. Depois de importar o addon, a navegação funciona dentro do Minecraft.

### 1. Requisitos e pasta de trabalho

- Python **3.12**, com `pip`, para executar os exemplos abaixo.
- Pillow, instalado pelo arquivo `requirements.txt`.
- Um editor de imagens que exporte PNG, para desenhar as ruas.
- Minecraft Bedrock compatível com o mínimo declarado nos manifests, **1.21.130**, e com `@minecraft/server` e `@minecraft/server-ui` **2.0.0**.

Extraia o ZIP antes de executar os comandos. Abra a pasta que contém `BP`, `RP`, `navigation`, `tools` e `requirements.txt`. No Windows, digite `cmd` na barra de endereço dessa pasta e pressione Enter. Os comandos deste tutorial são para esse **Prompt de Comando**, aberto na raiz do projeto.

Confira o Python e instale a dependência com o mesmo interpretador.

```bat
py -3.12 --version
py -3.12 -m pip install -r requirements.txt
```

Se o comando `py` falhar, consulte a seção de solução de problemas ao final desta parte.

### 2. Arquivos que você vai usar

| Arquivo | Função |
| --- | --- |
| `RP/textures/minimap/world_map.png` | Imagem colorida exibida no minimapa. |
| `navigation/ruas_modelo.png` | Máscara com as ruas desenhadas em branco. |
| `navigation/roads.json` | Configuração de calibração e malha atual das ruas. |
| `navigation/roads.generated.json` | Resultado da conversão nos exemplos deste tutorial. |
| `tools/mask_to_roads.py` | Converte a máscara em nós, ruas e caminhos. |
| `tools/build_gps.py` | Compila a navegação, os recursos visuais e o addon. |
| `tools/check_installation.py` | Confere arquivos, versões, dependências e identificação do pacote. |
| `dist/Coptaine_Minimap_GPS.mcaddon` | Addon gerado para importar no Minecraft. |

Este ZIP já contém uma imagem, uma máscara e uma malha configurada com **847 ruas**. Para recompilar essa malha atual, basta executar os comandos da seção 7, usando `navigation/roads.json` no argumento `--roads`.

### 3. Preparar a imagem e desenhar as ruas

1. Coloque a imagem colorida do mapa em `RP/textures/minimap/world_map.png`.
2. Crie uma imagem de máscara com as **mesmas dimensões, orientação e área cartografada**. Desenhar em uma camada sobre o mapa ajuda a manter o alinhamento.
3. Use fundo preto e linhas brancas contínuas no **centro das ruas**. Para a primeira tentativa, use traços finos de 1 a 3 pixels.
4. Nos cruzamentos onde é permitido passar de uma rua para outra, una os traços. Pontas soltas e pequenos espaços podem separar a malha.
5. Exporte somente a camada das ruas com o fundo preto para `navigation/ruas_modelo.png`.

Desenhe o caminho percorrível, incluindo as curvas. Contornar os dois lados de uma avenida pode criar duas vias paralelas na malha. Textos, prédios, calçadas e enfeites claros também podem ser interpretados como ruas.

A máscara identifica conexões entre pixels. Para um viaduto que cruza outra rua sem acesso, ajuste a malha manualmente para representar as vias como conexões separadas. A extração da imagem não atribui alturas nem sentidos de trânsito automaticamente.

O arquivo fornecido usa imagens de **2736 × 3168 pixels**. Ao mudar o tamanho, mantenha a correspondência entre a imagem colorida e a máscara. A dimensão em pixels e a extensão em blocos são configurações diferentes.

### 4. Calibrar a imagem com as coordenadas do mundo

Antes de converter uma máscara nova, ajuste o objeto `map` em `navigation/roads.json`. Os valores presentes neste pacote são os seguintes.

```json
"map": {
  "originX": -2001,
  "originZ": -1153,
  "spanX": 2736,
  "spanZ": 3168,
  "blockMin": 128,
  "dimension": "minecraft:overworld"
}
```

| Campo | Significado |
| --- | --- |
| `originX` | Coordenada X correspondente à borda esquerda da imagem. |
| `originZ` | Coordenada Z correspondente à borda superior da imagem. |
| `spanX` | Largura total da área representada, em blocos. |
| `spanZ` | Altura total da área representada, no eixo Z, em blocos. |
| `blockMin` | Base usada pelo zoom mais próximo. Nesta edição, o fator visual padrão é 1,2. |
| `dimension` | Dimensão do mapa, como `minecraft:overworld`. |

O mapeamento segue X crescente para a direita e Z crescente para baixo. Prepare a imagem nessa orientação. A borda direita fica em `originX + spanX`, e a inferior em `originZ + spanZ`.

Para obter os valores em outro mundo, use os limites conhecidos da imagem ou dois pontos de referência com coordenadas X/Z conhecidas, separados nos dois eixos. Confira também um terceiro local. Um erro parecido em toda a cidade sugere deslocamento da origem. Um erro que aumenta com a distância sugere escala incorreta.

Se mudar a calibração depois de converter a máscara, **converta novamente e recompile**. Os nós e os caminhos já gerados também guardam coordenadas do mundo. Alterar apenas `map` deixa esses pontos com os valores anteriores.

### 5. Converter a máscara em ruas

Execute na raiz do projeto.

```bat
py -3.12 tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96
```

O script lê a calibração de `navigation/roads.json` e cria `navigation/roads.generated.json`. Nesse resultado, `configured` fica `true` e `demo` fica `false`. Revise esse arquivo antes de compilar. A saída do comando também informa a quantidade de nós, ruas e componentes desconectados.

O arquivo gerado mantém a configuração do mapa, os ajustes de navegação e os destinos do arquivo de configuração quando `demo` é `false`. As listas `nodes` e `edges` são reconstruídas a partir da máscara. Isso também recria IDs, caminhos e regras das ruas. Ao converter novamente, reaplique os ajustes manuais de trânsito ou preserve uma cópia editada para usar na compilação.

| Opção | Uso |
| --- | --- |
| `--config` | JSON de onde serão lidos mapa, ajustes e destinos. O padrão é `navigation/roads.json`. |
| `--output` | Caminho do JSON gerado. O padrão é `navigation/roads.generated.json`. |
| `--threshold 96` | Aceita traços brancos e cinza claro. O padrão do script é 200. Valores menores também podem captar ruído. |
| `--simplify 0.6` | Tolerância de simplificação da máscara, em pixels. Valores maiores reduzem os trechos e podem cortar curvas. |
| `--min-component 8` | Descarta componentes com menos de 8 pixels. Diminuir pode recuperar vias curtas e também incluir ruído. |

Exemplo para uma máscara excessivamente detalhada, a ser conferido visualmente depois da conversão.

```bat
py -3.12 tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96 --simplify 1.0
```

### 6. Revisar ruas e adicionar destinos

Trabalhe no JSON que será passado para `build_gps.py`. No fluxo deste tutorial, é `navigation/roads.generated.json`.

**Conexões e caminhos.** Cada entrada de `nodes` precisa de um `id` único e de coordenadas `x` e `z`. Cada rua em `edges` tem um `id` próprio, os campos `from` e `to` apontando para nós existentes e, opcionalmente, uma lista `path` para representar curvas. O primeiro ponto de `path` deve coincidir com o nó `from`, e o último com o nó `to`.

**Sentido e modo de circulação.** Nas ruas extraídas, o padrão é mão dupla para veículos e pedestres. O exemplo abaixo mostra os campos que você pode editar dentro de uma rua existente.

```json
"oneWay": true,
"walkOneWay": false,
"modes": ["car", "walk"]
```

- `oneWay: true` limita veículos ao sentido `from` → `to`.
- `walkOneWay: false` permite que pedestres percorram essa rua nos dois sentidos. Use `true` junto com `oneWay: true` para restringir pedestres também.
- `modes: ["walk"]` cria uma ligação exclusiva para pedestres.
- `modes: ["car"]` cria uma ligação exclusiva para veículos.

**Destinos salvos.** Edite a lista `destinations` para colocar locais no menu do GPS. Este é um exemplo dentro da área do mapa fornecido. Confira as coordenadas de cada destino no seu mundo.

```json
"destinations": [
  {
    "name": "Heliponto",
    "x": -476,
    "z": -172
  }
]
```

Você também pode acrescentar `y` a destinos e pontos da malha para representar altura. A extração da máscara fornece X/Z. Para distinguir níveis de vias, é preciso cadastrar a altura dos pontos relevantes.

Coloque destinos perto de ruas acessíveis. A configuração atual usa `maxSnapDistance: 32`, que limita a distância para associar origem e destino a uma rua. `offRouteDistance` controla o afastamento considerado para recalcular, `arrivalRadius` a proximidade de chegada e `levelTolerance` a tolerância de altura quando há coordenadas Y cadastradas.

Salve como JSON válido, com aspas duplas e sem vírgula após o último item de cada lista ou objeto. O conversor lê o arquivo de configuração como JSON estrito.

### 7. Gerar e verificar o addon

Após converter e revisar as ruas, execute estes dois comandos.

```bat
py -3.12 tools\build_gps.py --roads navigation\roads.generated.json
py -3.12 tools\check_installation.py dist\Coptaine_Minimap_GPS.mcaddon
```

Para recompilar a malha que já veio no ZIP, use o comando abaixo no lugar do primeiro.

```bat
py -3.12 tools\build_gps.py --roads navigation\roads.json
```

O resultado será `dist/Coptaine_Minimap_GPS.mcaddon`, acompanhado de `dist/build-info.json`. Cada compilação incrementa a versão dos pacotes. Por exemplo, uma base 1.1.16 será compilada como 1.1.17. A compilação também atualiza os arquivos gerados em `BP` e `RP`.

Mantenha a máscara e o JSON de ruas como fontes das suas alterações. O compilador gera os dados de navegação em `BP/scripts/data` e a geometria, animações e expressões da rota em `RP`. Edições feitas diretamente nesses arquivos gerados podem ser substituídas na próxima compilação.

O verificador confere a estrutura dos pacotes, versões, dependências e hashes. A aparência, o alinhamento, a circulação e o tempo de carregamento precisam ser conferidos dentro do Minecraft.

### 8. Importar e testar uma rota no Minecraft

1. Abra o `.mcaddon` gerado e espere a importação dos dois pacotes.
2. Nas configurações do mundo, ative o **BP e o RP da mesma compilação**. Ao atualizar, confira se o mundo está usando o par novo.
3. Entre no mundo e obtenha os itens com comandos, se você tiver permissão.

```mcfunction
/give @s coptaine:minimap
/give @s coptaine:gps
```

4. Segure o minimapa para exibi-lo. Use o item GPS, escolha **Escolher destino** e selecione um local salvo ou informe X/Z. O menu também permite trocar entre veículo e a pé.
5. Escolha um ponto próximo de uma rua conectada à sua posição. Confira a linha sobre as curvas, a chegada e o recálculo ao sair do trajeto.

Os comandos abaixo também abrem o menu, cancelam uma rota e mostram o diagnóstico das propriedades. Execute-os no chat como jogador. O argumento final é obrigatório para `/scriptevent`.

```mcfunction
/scriptevent coptaine:gps abrir
/scriptevent coptaine:gps_stop parar
/scriptevent coptaine:gps_diagnostico verificar
```

### 9. Limites e solução de problemas

| Situação | O que conferir |
| --- | --- |
| O comando aparece depois de `>>>` e dá `SyntaxError` | Você está no console interativo do Python. Digite `exit()` e execute os comandos no CMD. |
| `py` ou Python não encontrado | Use o caminho completo do Python, conforme os comandos abaixo. |
| `No module named PIL` | Instale `requirements.txt` com o mesmo Python usado na conversão e na compilação. |
| Nenhuma rua utilizável | Confira o fundo preto, os traços claros e contínuos, a transparência e o limiar. Pixels de rua precisam ter alfa de pelo menos 128. |
| Muitas ruas desconectadas | Revise falhas nos traços e cruzamentos. O limiar 96 pode ajudar com linhas cinza, mas confira se ele criou conexões indesejadas. |
| Destino fora dos limites ou jogador deslocado no mapa | Confira origem, extensão, orientação da imagem e dimensão. Depois de corrigir a calibração, converta e compile novamente. |
| Sem ligação ou longe de uma rua | Confira a continuidade da malha, as regras de modo/sentido e a distância de associação configurada. |
| `gps_schema` ou propriedades ausentes | Use o BP e o RP da mesma compilação e confira o resultado de `check_installation.py`. Verifique também pacotes que redefinem o jogador. |

Limites desta edição das ferramentas.

- Até **16.777.216 pixels** no total da máscara.
- Até **1.000.000 de pixels claros de ruas** e no máximo **40% da máscara** classificada como rua.
- Até **1.600 conexões de ruas** e **3.000 trechos de caminho antes da otimização visual** na validação do compilador.
- A edição 1.1.16 simplifica a linha desenhada com tolerância de até um bloco ao longo do progresso do trajeto. A malha de navegação continua sendo usada no cálculo.

Para o Python 3.12 instalado no caminho usado neste projeto no Windows, os comandos equivalentes são os seguintes.

```bat
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" -m pip install -r requirements.txt
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\build_gps.py --roads navigation\roads.generated.json
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\check_installation.py dist\Coptaine_Minimap_GPS.mcaddon
```

Se o Python estiver instalado em outra pasta, substitua o caminho do executável pelo caminho da sua instalação.

---

## English

This project combines a minimap built from a fixed image with a GPS that calculates routes through registered streets. The map image moves as the player travels. The GPS selects the streets in the route and draws a line over the minimap.

Road preparation and addon compilation run on your computer with Python. After importing the addon, navigation runs inside Minecraft.

### 1. Requirements and working directory

- Python **3.12**, with `pip`, to run the commands below.
- Pillow, installed through `requirements.txt`.
- An image editor that exports PNG files, to draw the road mask.
- Minecraft Bedrock compatible with the manifests' declared minimum, **1.21.130**, and with `@minecraft/server` and `@minecraft/server-ui` **2.0.0**.

Extract the ZIP before running commands. Open the folder containing `BP`, `RP`, `navigation`, `tools`, and `requirements.txt`. On Windows, type `cmd` in that folder's address bar and press Enter. Run this tutorial's commands in that **Command Prompt**, from the project root.

Check Python and install the dependency using the same interpreter.

```bat
py -3.12 --version
py -3.12 -m pip install -r requirements.txt
```

If `py` fails, see the troubleshooting section at the end of this part.

### 2. Files you will use

| File | Purpose |
| --- | --- |
| `RP/textures/minimap/world_map.png` | Color image displayed on the minimap. |
| `navigation/ruas_modelo.png` | Mask with the roads drawn in white. |
| `navigation/roads.json` | Map calibration and the current road network. |
| `navigation/roads.generated.json` | Conversion output used in this tutorial. |
| `tools/mask_to_roads.py` | Converts the mask into nodes, road connections, and paths. |
| `tools/build_gps.py` | Compiles navigation data, visual resources, and the addon. |
| `tools/check_installation.py` | Checks files, versions, dependencies, and build identification. |
| `dist/Coptaine_Minimap_GPS.mcaddon` | Generated addon to import into Minecraft. |

This ZIP already includes a map image, a mask, and a configured network with **847 road connections**. To rebuild that existing network, use section 7 with `navigation/roads.json` as the `--roads` argument.

### 3. Prepare the map image and draw the roads

1. Place the color map image at `RP/textures/minimap/world_map.png`.
2. Create a mask with the **same dimensions, orientation, and mapped area**. Drawing on a layer over the map helps keep everything aligned.
3. Use a black background and continuous white lines along the **center of each street**. Start with thin lines, around 1 to 3 pixels wide.
4. Join the lines at intersections where players can turn from one street onto another. Small gaps can disconnect parts of the network.
5. Export the road layer and black background as `navigation/ruas_modelo.png`.

Draw the actual travel path, including curves. Drawing both borders of an avenue may create two parallel roads. Bright labels, buildings, sidewalks, and decorations can also be interpreted as roads.

The mask detects connections between pixels. For an overpass crossing another street without an interchange, edit the network manually so the two roads remain separate connections. Image extraction does not automatically assign elevations or traffic directions.

The supplied files use **2736 × 3168-pixel images**. If you change the size, keep the color map and the mask aligned. Pixel dimensions and the map's extent in blocks are separate settings.

### 4. Calibrate the image against world coordinates

Before converting a new mask, edit the `map` object in `navigation/roads.json`. These are the values supplied in this package.

```json
"map": {
  "originX": -2001,
  "originZ": -1153,
  "spanX": 2736,
  "spanZ": 3168,
  "blockMin": 128,
  "dimension": "minecraft:overworld"
}
```

| Field | Meaning |
| --- | --- |
| `originX` | World X coordinate at the image's left edge. |
| `originZ` | World Z coordinate at the image's top edge. |
| `spanX` | Total width of the mapped area, in blocks. |
| `spanZ` | Total height of the mapped area along Z, in blocks. |
| `blockMin` | Base used for the closest zoom level. This edition's default visual factor is 1.2. |
| `dimension` | Map dimension, such as `minecraft:overworld`. |

The mapping assumes increasing X to the right and increasing Z downward. Prepare the image in that orientation. The right edge is `originX + spanX`, and the bottom edge is `originZ + spanZ`.

For another world, use known image boundaries or two landmarks with known X/Z coordinates, separated along both axes. Check a third location as well. A similar offset throughout the city suggests an origin error. An error that grows with distance suggests an incorrect scale.

If you change calibration after converting the mask, **convert and compile again**. Generated nodes and paths already contain world coordinates. Changing only `map` leaves those points at their previous coordinates.

### 5. Convert the mask into a road network

Run this command from the project root.

```bat
py -3.12 tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96
```

The script reads calibration from `navigation/roads.json` and creates `navigation/roads.generated.json`. It sets `configured` to `true` and `demo` to `false`. Review the generated file before compiling. The command also reports the number of nodes, road connections, and disconnected components.

The output retains the map configuration, navigation settings, and destinations from the configuration file when `demo` is `false`. The `nodes` and `edges` lists are rebuilt from the mask, including their IDs, paths, and road rules. After converting again, reapply manual traffic edits or keep an edited copy for compilation.

| Option | Purpose |
| --- | --- |
| `--config` | JSON supplying map settings, navigation settings, and destinations. Defaults to `navigation/roads.json`. |
| `--output` | Generated JSON path. Defaults to `navigation/roads.generated.json`. |
| `--threshold 96` | Accepts white and light gray lines. The script default is 200. Lower values can also include noise. |
| `--simplify 0.6` | Mask simplification tolerance, in pixels. Higher values reduce segments and may cut across curves. |
| `--min-component 8` | Discards components smaller than 8 pixels. Lower values may recover short roads and also include noise. |

Example for an overly detailed mask, which should be visually reviewed after conversion.

```bat
py -3.12 tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96 --simplify 1.0
```

### 6. Review roads and add destinations

Edit the JSON you will pass to `build_gps.py`. In this tutorial, that file is `navigation/roads.generated.json`.

**Connections and paths.** Every `nodes` entry needs a unique `id` and `x` and `z` coordinates. Every road in `edges` has its own `id`, `from` and `to` fields referencing existing nodes, and an optional `path` list describing curves. The first point in `path` must match the `from` node, and the last point must match the `to` node.

**Traffic directions and travel modes.** Extracted roads default to two-way travel for vehicles and pedestrians. This example shows fields you can edit inside an existing road entry.

```json
"oneWay": true,
"walkOneWay": false,
"modes": ["car", "walk"]
```

- `oneWay: true` restricts vehicles to the `from` → `to` direction.
- `walkOneWay: false` allows pedestrians to travel both ways on that road. Use `true` together with `oneWay: true` to restrict pedestrians as well.
- `modes: ["walk"]` creates a pedestrian-only connection.
- `modes: ["car"]` creates a vehicle-only connection.

**Saved destinations.** Edit the `destinations` list to add places to the GPS menu. This example is within the supplied map's boundaries. Check each destination's coordinates in your world.

```json
"destinations": [
  {
    "name": "Helipad",
    "x": -476,
    "z": -172
  }
]
```

You can also add `y` to destinations and network points to represent elevation. Mask extraction supplies X/Z. To distinguish road levels, enter the heights of the relevant points.

Place destinations near accessible streets. The current configuration uses `maxSnapDistance: 32`, limiting how far the origin and destination may be from a road. `offRouteDistance` controls the distance used to trigger recalculation, `arrivalRadius` controls arrival proximity, and `levelTolerance` controls height tolerance when Y coordinates are supplied.

Save valid JSON, using double quotes and no trailing comma after the final item of a list or object. The mask converter reads the configuration file as strict JSON.

### 7. Build and check the addon

After converting and reviewing the roads, run these two commands.

```bat
py -3.12 tools\build_gps.py --roads navigation\roads.generated.json
py -3.12 tools\check_installation.py dist\Coptaine_Minimap_GPS.mcaddon
```

To rebuild the network already supplied in the ZIP, use this command instead of the first one.

```bat
py -3.12 tools\build_gps.py --roads navigation\roads.json
```

The output is `dist/Coptaine_Minimap_GPS.mcaddon`, accompanied by `dist/build-info.json`. Each build increments the pack version. For example, a 1.1.16 base builds as 1.1.17. Compilation also updates generated files in `BP` and `RP`.

Keep your mask and road JSON as the source of your changes. The compiler generates navigation data in `BP/scripts/data` and route geometry, animations, and expressions in `RP`. Direct edits to those generated files may be replaced by the next build.

The checker verifies pack structure, versions, dependencies, and hashes. Appearance, alignment, traffic behavior, and loading time must be checked inside Minecraft.

### 8. Import and test a route in Minecraft

1. Open the generated `.mcaddon` and wait for both packs to import.
2. In the world settings, enable the **BP and RP from the same build**. When updating, check that the world is using the new pair.
3. Enter the world and obtain the items with commands if you have permission.

```mcfunction
/give @s coptaine:minimap
/give @s coptaine:gps
```

4. Hold the minimap to display it. Use the GPS item, choose **Escolher destino** (Choose destination), and select a saved place or enter X/Z. The menu also lets you switch between vehicle and pedestrian modes.
5. Choose a point near a road connected to your location. Check the line along curves, arrival behavior, and route recalculation after leaving the path.

These commands also open the menu, cancel a route, and display the property diagnostic. Run them in chat as a player. The final argument is required by `/scriptevent`.

```mcfunction
/scriptevent coptaine:gps open
/scriptevent coptaine:gps_stop stop
/scriptevent coptaine:gps_diagnostico check
```

### 9. Limits and troubleshooting

| Situation | What to check |
| --- | --- |
| You type the command after `>>>` and receive `SyntaxError` | You are in Python's interactive console. Enter `exit()` and run the commands in Command Prompt. |
| `py` or Python cannot be found | Use the full Python path shown below. |
| `No module named PIL` | Install `requirements.txt` with the same Python used to convert and build. |
| No usable roads | Check the black background, continuous bright lines, transparency, and threshold. Road pixels need an alpha value of at least 128. |
| Many disconnected roads | Review gaps and intersections. Threshold 96 may help with gray lines, but check for unwanted connections. |
| Destination outside the map, or a misplaced player marker | Check the origin, extent, image orientation, and dimension. After correcting calibration, convert and compile again. |
| No connection, or too far from a road | Check network continuity, direction/mode rules, and the configured snapping distance. |
| Missing `gps_schema` or other properties | Use the BP and RP from the same build and check the `check_installation.py` result. Also inspect packs that redefine the player. |

Limits in this edition of the tools.

- Up to **16,777,216 total pixels** in the mask.
- Up to **1,000,000 bright road pixels**, with at most **40% of the mask** classified as road.
- Up to **1,600 road connections** and **3,000 path segments before visual optimization** in compiler validation.
- Edition 1.1.16 simplifies the displayed line with a tolerance of up to one block along route progress. The navigation network is still used for route calculation.

For Python 3.12 installed at the Windows path used in this project, the equivalent commands are as follows.

```bat
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" -m pip install -r requirements.txt
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\mask_to_roads.py navigation\ruas_modelo.png --config navigation\roads.json --output navigation\roads.generated.json --threshold 96
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\build_gps.py --roads navigation\roads.generated.json
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" tools\check_installation.py dist\Coptaine_Minimap_GPS.mcaddon
```

If Python is installed elsewhere, replace the executable path with the path to your installation.
