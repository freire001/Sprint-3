"""Teste de ponta a ponta com a API Gemini SIMULADA (não gasta chave).
Uso: pip install playwright pillow && python tests/e2e.py [pasta_das_capturas]"""
import base64, functools, io, json, struct, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright, expect

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = Path(sys.argv[1] if len(sys.argv) > 1 else "capturas-teste"); SAIDA.mkdir(parents=True, exist_ok=True)

class Quieto(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quieto, directory=str(RAIZ)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

def wav():
    pcm = b"\0\0" * 2400
    return b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 24000, 48000, 2, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm

def alimento(n, p, k, pr, c, g):
    return dict(nome=n, peso_g=p, kcal_100g=k, proteina_100g=pr, carboidrato_100g=c, gordura_100g=g)
ANALISE = dict(eh_comida=True, motivo="", nome_prato="Arroz, feijão, frango e salada", confianca="média",
    premissas="Presumi preparo com pouco óleo.", itens=[alimento("Arroz branco", 150, 128, 2.5, 28, .2),
    alimento("Feijão carioca", 100, 76, 4.8, 14, .5), alimento("Frango grelhado", 120, 159, 32, 0, 2.5),
    alimento("Salada de folhas", 60, 15, 1.4, 2.9, .2)])
estado = dict(modo="ok", pedidos=[])

def api(route):
    req = route.request
    cors = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"}
    if req.method == "OPTIONS": return route.fulfill(status=204, headers=cors)
    corpo = req.post_data_json; modelo = req.url.split("/models/")[1].split(":")[0]
    estado["pedidos"].append((modelo, req.headers.get("x-goog-api-key"), corpo))
    if estado["modo"] != "ok":
        return route.fulfill(status=int(estado["modo"]), headers=cors, json={"error": {"message": "API key not valid"}})
    if "tts" in modelo: parte = {"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(wav()).decode()}}
    elif "transcribe" in modelo: parte = {} if estado.get("vazio") else {"text": "o suco é sem açúcar"}
    elif corpo["generationConfig"] if "generationConfig" in corpo else None:
        parte = {"text": json.dumps(estado.get("analise", ANALISE))}
    else: parte = {"text": "Seu prato combina cereal, leguminosa, proteína e folhas. Uma fruta de sobremesa acrescentaria fibras e vitamina C. Os valores são estimativas."}
    route.fulfill(status=200, headers=cors, json={"candidates": [{"content": {"parts": [parte]}, "finishReason": "STOP"}]})

img = Image.new("RGB", (900, 650), "#8a6a4a"); d = ImageDraw.Draw(img)
d.ellipse((130, 40, 770, 610), fill="#f2f0ea")
for caixa, cor in [((220, 150, 440, 360), "#fbf8ee"), ((450, 130, 660, 320), "#7a3f22"), ((250, 370, 480, 520), "#c98a3d"), ((500, 340, 690, 500), "#4f8a3a")]:
    d.ellipse(caixa, fill=cor)
buf = io.BytesIO(); img.save(buf, "JPEG"); FOTO = {"name": "prato.jpg", "mimeType": "image/jpeg", "buffer": buf.getvalue()}

with sync_playwright() as p:
    nav = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = nav.new_context(viewport={"width": 760, "height": 900}, permissions=["microphone"])
    pg = ctx.new_page(); problemas = []
    pg.on("pageerror", lambda e: problemas.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and problemas.append(m.text))
    pg.route("https://generativelanguage.googleapis.com/**", api)
    pg.goto(f"http://127.0.0.1:{srv.server_port}/index.html")
    erro = lambda i: pg.locator("#" + i).inner_text()
    def ok(cond, nome):
        assert cond, nome; print("OK ", nome)

    pg.screenshot(path=SAIDA / "1-inicio.png")
    pg.click("#analisar"); ok("foto" in erro("erro-visao"), "exige foto")
    pg.set_input_files("#foto", files=[FOTO]); pg.wait_for_selector("#previa:visible")
    pg.click("#analisar"); ok("privacidade" in erro("erro-visao"), "exige consentimento")
    pg.check("#consentimento")
    pg.click("#analisar"); ok("chave" in erro("erro-visao"), "exige chave")
    pg.fill("#chave", "chave-de-teste")
    pg.fill("#observacao", "sou diabético"); pg.click("#analisar")
    ok("Remova" in erro("erro-visao") and not estado["pedidos"], "bloqueia dado de saúde sem chamar a API")
    pg.fill("#observacao", "")
    pg.click("#gravar"); pg.wait_for_timeout(1200); pg.click("#gravar")
    expect(pg.locator("#observacao")).to_have_value("o suco é sem açúcar")
    ok(estado["pedidos"][-1][2]["contents"][0]["parts"][0]["inlineData"]["mimeType"] == "audio/wav", "transcrição envia WAV")
    estado["vazio"] = True; pg.fill("#observacao", "")
    pg.click("#gravar"); pg.wait_for_timeout(1200); pg.click("#gravar")
    expect(pg.locator("#status-voz")).to_contain_text("Transcrito")
    ok("flash-lite" in estado["pedidos"][-1][0], "transcrição vazia usa o modelo reserva")
    estado["vazio"] = False; pg.fill("#observacao", "o suco é sem açúcar")
    pg.click("#analisar"); pg.wait_for_selector("#resultado:visible")
    ok("430 g" in erro("totais"), "totais calculados")
    ok(pg.is_disabled("#orientar"), "orientação bloqueada antes da revisão")
    antes = erro("totais"); pg.locator("#itens input[type=number]").first.fill("100")
    ok(antes != erro("totais"), "recalcula ao editar o peso")
    pg.check("#revisado"); pg.click("#orientar"); pg.wait_for_selector("#bloco-texto:visible")
    pg.click("#ouvir"); pg.wait_for_selector("#audio:visible"); ok(True, "texto e áudio gerados")
    ok(all(k == "chave-de-teste" for _, k, _ in estado["pedidos"]), "chave vai no cabeçalho")
    pg.screenshot(path=SAIDA / "completo.png", full_page=True)
    pg.locator("#resultado").screenshot(path=SAIDA / "2-resultado.png")
    pg.locator("#orientacao").screenshot(path=SAIDA / "3-orientacao.png")
    pg.locator("#t-foto").locator("..").screenshot(path=SAIDA / "4-entrada.png")
    pg.locator("#t-hist").locator("..").screenshot(path=SAIDA / "5-historico.png")

    for modo, trecho in [("400", "inválida"), ("429", "Limite"), ("503", "indisponível")]:
        estado["modo"] = modo
        pg.click("#ouvir"); pg.wait_for_selector("#erro-fala:visible"); ok(trecho in erro("erro-fala"), f"erro {modo} na voz")
        pg.click("#orientar"); pg.wait_for_selector("#erro-texto:visible"); ok(trecho in erro("erro-texto"), f"erro {modo} no texto")
        estado["modo"] = "ok"; pg.click("#orientar"); pg.wait_for_selector("#bloco-texto:visible"); estado["modo"] = modo
    pg.click("#gravar"); pg.wait_for_timeout(800); pg.click("#gravar"); pg.wait_for_selector("#erro-visao:visible")
    ok("Transcrição" in erro("erro-visao"), "erro na transcrição")
    pg.click("#analisar"); expect(pg.locator("#erro-visao")).to_contain_text("Análise de imagem")
    ok(True, "erro na visão")

    estado["modo"] = "ok"; estado["analise"] = dict(ANALISE, eh_comida=False, motivo="A foto mostra um teclado.", itens=[])
    pg.click("#analisar"); expect(pg.locator("#erro-visao")).to_contain_text("Fora do escopo")
    ok(not pg.is_visible("#resultado"), "recusa fora do escopo")
    ok(pg.locator("#historico li").count() == 1, "histórico registra a sessão")
    pg.reload(); ok(pg.locator("#historico li img").count() == 1, "histórico sobrevive ao recarregar")
    ok(pg.input_value("#chave") == "", "chave não é salva")
    pg.set_viewport_size({"width": 360, "height": 740})
    ok(pg.evaluate("document.documentElement.scrollWidth <= 360"), "sem rolagem horizontal no celular")
    ok(not problemas, f"sem erros de JavaScript/CSP {problemas}")
    nav.close()
srv.shutdown()
