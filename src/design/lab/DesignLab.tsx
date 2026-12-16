"use client";
import { useState } from "react";
import { GLYPHES, Icone, type NomGlyphe } from "../icons";
import { Bandeau, EclatPrix, Etiquette, Initiale, Jauge, Ligne, MiseAuPoint, Montant, Rubriques, Surtitre, Tampon, Vide } from "../ui";
import s from "./lab.module.css";

const COULEURS: { nom: string; var: string; hex: string; role: string; clair?: boolean }[] = [
  { nom: "Nuit", var: "--pc-noir", hex: "#0D0A09", role: "Le fond. Toujours." },
  { nom: "Papier", var: "--pc-papier", hex: "#F1EADB", role: "Le texte, et les objets de papier.", clair: true },
  { nom: "Flash", var: "--pc-flash", hex: "#FFD400", role: "L'action, la sélection, le gain.", clair: true },
  { nom: "Rouge", var: "--pc-rouge", hex: "#FF3B2F", role: "L'alerte, le scoop, la perte." },
];

const GRIS: { var: string; hex: string; role: string }[] = [
  { var: "--pc-noir-2", hex: "#171311", role: "Encadré" },
  { var: "--pc-noir-3", hex: "#241D1A", role: "Creux, jauge vide" },
  { var: "--pc-gris-2", hex: "#6F6860", role: "Texte éteint" },
  { var: "--pc-gris", hex: "#A69E92", role: "Texte second" },
];

const RUBRIQUES = [
  { id: "fil", label: "Fil" },
  { id: "classements", label: "Classements" },
  { id: "echanges", label: "Échanges", pastille: 2 },
  { id: "soirees", label: "Soirées" },
] as const;
type Rub = (typeof RUBRIQUES)[number]["id"];

/** Planche de style vivante : tout ce que contient src/design, sur une page. */
export function DesignLab() {
  const [rub, setRub] = useState<Rub>("fil");
  const [filtre, setFiltre] = useState("tous");
  const [coup, setCoup] = useState(0);
  return (
    <main className={`seul ${s.page}`}>
      <header className={s.tete}>
        <span className="brand" data-taille="grand">
          <b>People</b>
          <i>collection</i>
        </span>
        <div className="landing-date pc-micro">
          <span>Planche de style</span>
          <span>src/design</span>
        </div>
        <p className="pc-voix">Un tabloïd people tiré la nuit, au flash. Les joueurs sont les paparazzis, le groupe est la rédaction, les cartes sont les scoops.</p>
      </header>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Quatre couleurs</h2>
          <span className="pc-legende">01</span>
        </div>
        <div className={s.couleurs}>
          {COULEURS.map((c) => (
            <div key={c.var} className={s.couleur} style={{ background: `var(${c.var})`, color: c.clair ? "var(--pc-encre)" : "var(--pc-papier)" }}>
              <b>{c.nom}</b>
              <span>{c.hex}</span>
              <p>{c.role}</p>
            </div>
          ))}
        </div>
        <div className={s.gris}>
          {GRIS.map((g) => (
            <div key={g.var}>
              <i style={{ background: `var(${g.var})` }} />
              <span className="pc-micro">{g.hex}</span>
              <span className="small muted">{g.role}</span>
            </div>
          ))}
        </div>
        <p className="muted small">Pas de vert, pas de bleu, pas de dégradé. Un gain est jaune, une perte est rouge. Les couleurs des huit types et les matières des raretés appartiennent aux cartes : on ne les sort que pour parler d'une carte.</p>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Trois voix</h2>
          <span className="pc-legende">02</span>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">Une · Archivo 900, étroit, capitales</span>
          <p className="pc-une">Flashé en <em>pleine</em> soirée</p>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">Titre</span>
          <p className="pc-titre">La reine du karaoké rechute</p>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">Intertitre · Sous-titre</span>
          <p className="pc-inter">Avis de recherche</p>
          <p className="pc-sous">Capacités de la carte</p>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">La voix · Instrument Serif italique</span>
          <p className="pc-voix">« Il jure qu'il rentrait tôt. Il est quatre heures. »</p>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">Texte courant · Archivo 400 et 700</span>
          <p>Prends quelqu'un en photo, en vrai, devant toi. L'IA regarde la tenue, la pose et le décor, puis <b>écrit sa carte</b>. Le reste du groupe <em>jugera</em>.</p>
        </div>
        <div className={s.specimen}>
          <span className="pc-micro">La donnée · JetBrains Mono, capitales</span>
          <p className="pc-legende">Ph. Tom · il y a 2 h · vue 03/05 · Rooftop</p>
          <p className="pc-chiffre" style={{ fontSize: 64 }}>1 240</p>
        </div>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Boutons</h2>
          <span className="pc-legende">03</span>
        </div>
        <p className="muted small">Un pavé plein. À l'appui, il passe en négatif d'un coup. Indisponible, il est hachuré.</p>
        <div className="stack">
          <button className="btn block">Générer la carte</button>
          <button className="btn dark block">Encore une photo (3/5)</button>
          <button className="btn ghost block">Reprendre la photo</button>
          <button className="btn danger block">Supprimer la carte</button>
          <button className="btn block" disabled>Plus de pellicule</button>
          <div className="row">
            <button className="btn small">Récupérer</button>
            <button className="btn small ghost">Refuser</button>
            <button className="btn small dark">Accepter</button>
            <button className="pc-lien">Voir tout <Icone nom="aller" /></button>
          </div>
        </div>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Étiquettes et rubriques</h2>
          <span className="pc-legende">04</span>
        </div>
        <Rubriques<Rub> items={RUBRIQUES} valeur={rub} onChange={setRub} label="Rubriques" />
        <div className="chips">
          {["tous", "ambianceur", "chill", "stratège", "chaos", "danseur"].map((f) => (
            <button key={f} className="chip" aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
              {f}
            </button>
          ))}
        </div>
        <div className="row">
          <Etiquette>Inconnu</Etiquette>
          <Etiquette ton="accent">Exclu</Etiquette>
          <Etiquette ton="alerte">En direct</Etiquette>
          <Etiquette ton="papier">Légende</Etiquette>
          <Etiquette ton="trait">Niv. 4</Etiquette>
          <span className="pc-pastille">3</span>
          <Montant glyphe="jeton" titre="jetons">1 240</Montant>
          <Montant glyphe="eclat" titre="éclats">12</Montant>
          <Montant glyphe="pellicule" titre="vues">3/5</Montant>
        </div>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Coupons à remplir</h2>
          <span className="pc-legende">05</span>
        </div>
        <div className="stack">
          <label>
            Pseudo
            <input defaultValue="Noé" />
          </label>
          <label>
            Surnom de la cible
            <input placeholder="Ex. Le Monsieur au Chapeau" />
          </label>
          <label>
            C'est un joueur du groupe ?
            <select defaultValue="">
              <option value="">Non, ou je ne sais pas</option>
              <option>Léa</option>
            </select>
          </label>
          <label>
            Comment te reconnaître ?
            <textarea rows={3} defaultValue={"Veste rouge, casquette à l'envers,\nun kebab dans chaque main."} />
          </label>
          <label>
            Prime
            <input type="range" min={0} max={100} defaultValue={40} />
          </label>
          <label>
            <input type="checkbox" defaultChecked />
            <span>Mon pote est d'accord pour devenir une carte dans ce groupe privé.</span>
          </label>
          <label>
            <input type="radio" name="lab-r" defaultChecked />
            <span>Accord demandé à chaque photo</span>
          </label>
          <label>
            <input type="radio" name="lab-r" />
            <span>Accord automatique</span>
          </label>
        </div>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Les motifs</h2>
          <span className="pc-legende">06</span>
        </div>

        <div className={s.motif}>
          <Surtitre>Le viseur</Surtitre>
          <p className="muted small">Quatre équerres. Elles cadrent, sélectionnent, accrochent le point.</p>
          <div className={s.viseurs}>
            <div className={`pc-viseur ${s.cible}`}>
              <span className="pc-micro">Sélection</span>
            </div>
            <div className={`pc-viseur ${s.cible}`} data-ton="papier" data-pose="dedans">
              <span className="pc-micro">Cadrage</span>
            </div>
            <div className={`pc-viseur ${s.cible}`} data-ton="alerte">
              <span className="pc-micro">Cible</span>
            </div>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>Le bandeau</Surtitre>
          <p className="muted small">Pleine largeur. Jaune pour une nouvelle, rouge pour une urgence. Le mot-clé est son négatif.</p>
          <div className="pc-pile-serree">
            <Bandeau cle="Exclu">Léa capturée au rooftop</Bandeau>
            <Bandeau cle="Alerte" ton="alerte">Ta série saute à minuit</Bandeau>
            <Bandeau cle="En direct" ton="papier" fin={<Icone nom="aller" />}>Soirée chez Tom</Bandeau>
            <Bandeau cle="Mode soirée" ton="nuit">Les gains montent jusqu'à 5 h</Bandeau>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>Le tampon</Surtitre>
          <p className="muted small">Un verdict, encré de travers. Sert aussi de réaction : pas d'émojis.</p>
          <div className={s.tampons} key={coup}>
            <Tampon taille="grand" frappe>K.O.</Tampon>
            <Tampon ton="accent" angle={4} frappe>Encaissé</Tampon>
            <Tampon ton="papier" angle={-3} frappe>Validé</Tampon>
            <Tampon taille="petit" angle={-8}>MDR</Tampon>
            <Tampon taille="petit" ton="papier" angle={5}>RIP</Tampon>
            <Tampon taille="petit" ton="accent" angle={-2}>Choc</Tampon>
          </div>
          <button className="pc-lien" onClick={() => setCoup((n) => n + 1)}>Retamponner <Icone nom="rafraichir" /></button>
        </div>

        <div className={s.motif}>
          <Surtitre>L'éclat-prix</Surtitre>
          <p className="muted small">La pastille dentelée des promos de kiosque. Une récompense, une prime, un prix.</p>
          <div className="row" style={{ gap: 20 }}>
            <EclatPrix>+50<small>jetons</small></EclatPrix>
            <EclatPrix ton="alerte" angle={7} taille={96}>×2<small>ce soir</small></EclatPrix>
            <EclatPrix ton="papier" taille={64} angle={-4}>Niv.<br />7</EclatPrix>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>Le papier</Surtitre>
          <p className="muted small">Le papier n'est jamais un fond d'écran : c'est un objet qu'on tient. Ticket, coupon, avis, reçu.</p>
          <div className="pc-papier pc-ticket">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
              <div>
                <p className="pc-micro">Reçu de capture · n° 0127</p>
                <p className="pc-inter">Butin</p>
              </div>
              <p className="pc-chiffre" style={{ fontSize: 44 }}>+85</p>
            </div>
            <div className="pc-pile-serree">
              <Ligne label="Capture">+5</Ligne>
              <Ligne label="Premier inconnu du jour">+30</Ligne>
              <Ligne label="Quête « Trois types »">+50</Ligne>
            </div>
            <div className="pc-talon row" style={{ justifyContent: "space-between" }}>
              <span className="pc-micro">À conserver</span>
              <Tampon taille="petit" ton="encre" angle={-4}>Payé</Tampon>
            </div>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>La planche-contact</Surtitre>
          <p className="muted small">Des vues numérotées. Ce qui manque reste un cadre vide.</p>
          <div className="pc-planche">
            {["Léa", "Tom", "", "Sam", "", "Inès", "", ""].map((n, i) => (
              <div key={i} className="pc-vue" data-vide={n ? undefined : ""}>
                {n ? <span className="pc-chiffre" style={{ fontSize: 34 }}>{n[0]}</span> : <span className="pc-chiffre" style={{ fontSize: 30 }}>?</span>}
                <span className="pc-vue-no">{String(i + 1).padStart(2, "0")}A</span>
              </div>
            ))}
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>La dépêche</Surtitre>
          <p className="muted small">Le fil du groupe se lit comme un fil d'agence : l'heure, la rubrique, le fait.</p>
          <div>
            <div className="pc-depeche">
              <span className="pc-depeche-heure">23:41</span>
              <div className="pc-depeche-corps">
                <Etiquette ton="accent">Capture</Etiquette>
                <p><b>Tom</b> a capturé <b>Léa</b>, « reine du karaoké ». Carte rare.</p>
              </div>
            </div>
            <div className="pc-depeche">
              <span className="pc-depeche-heure">23:12</span>
              <div className="pc-depeche-corps">
                <Etiquette ton="alerte">Baston</Etiquette>
                <p><b>Inès</b> a mis <b>Sam</b> K.O. au kebab de 4 h.</p>
              </div>
            </div>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>Les échelles</Surtitre>
          <p className="muted small">Graduées, à bouts carrés. Jamais de barre arrondie en dégradé.</p>
          <div className="stack">
            <Jauge valeur={0.72} label="Points de vie" />
            <Jauge valeur={0.4} ton="accent" label="Expérience" />
            <Jauge valeur={0.16} ton="alerte" taille="forte" label="Points de vie" />
            <div className="kpis">
              <div className="kpi"><b>12</b>cartes</div>
              <div className="kpi"><b>1 840</b>score</div>
              <div className="kpi"><b>5/8</b>types</div>
            </div>
          </div>
        </div>

        <div className={s.motif}>
          <Surtitre>Le vide et l'attente</Surtitre>
          <div className={s.deux}>
            <Vide phrase="Rien à la une. Le journal attend sa première photo." legende="Collection vide" />
            <MiseAuPoint legende="Mise au point" />
          </div>
          <div className="row">
            <Initiale nom="Noé" />
            <Initiale nom="Léa" ton="accent" />
            <Initiale nom="Tom" ton="papier" taille={56} />
          </div>
        </div>
      </section>

      <section className={s.bloc}>
        <div className="section-head">
          <h2>Les glyphes</h2>
          <span className="pc-legende">07</span>
        </div>
        <p className="muted small">Des silhouettes pleines, de la même famille que les glyphes de type des cartes. Pas d'icônes au trait, pas d'émojis.</p>
        <div className={s.glyphes}>
          {(Object.keys(GLYPHES) as NomGlyphe[]).map((n) => (
            <div key={n}>
              <Icone nom={n} taille={28} />
              <span>{n}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
