const express    = require('express');
const path       = require('path');
const db         = require('./config/db');
const bodyParser = require('body-parser');
const cors       = require('cors');

const app = express();

// ─── Moteur de templates ────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'pages'));

// ─── Middleware ─────────────────────────────────────────────────────────────
app.use(cors());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── HELPER : détecte si une tâche est en retard ────────────────────────────
function estEnRetard(tache) {
    if (tache.statut === 'terminée') return false;
    if (!tache.date_limite) return false;
    const limite = new Date(tache.date_limite);
    limite.setHours(23, 59, 59, 999);
    return limite < new Date();
}

// ═══════════════════════════════════════════════════════════════════════
//  PAGE PRINCIPALE — liste + recherche + filtres
// ═══════════════════════════════════════════════════════════════════════
app.get('/', (req, res) => {
    const { search, statut, priorite, erreur } = req.query;
    let query  = 'SELECT * FROM tache WHERE 1=1';
    const params = [];

    if (search)   { query += ' AND (titre LIKE ? OR description LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    if (statut)   { query += ' AND statut = ?';   params.push(statut);   }
    if (priorite) { query += ' AND priorite = ?'; params.push(priorite); }

    query += " ORDER BY FIELD(priorite,'haute','moyenne','basse'), id DESC";

    db.query(query, params, (err, taches) => {
        if (err) return res.status(500).send('Erreur BDD : ' + err.message);

        taches = taches.map(t => ({ ...t, enRetard: estEnRetard(t) }));
        const nbRetard = taches.filter(t => t.enRetard).length;

        res.render('index', {
            taches, nbRetard,
            search:   search   || '',
            statut:   statut   || '',
            priorite: priorite || '',
            erreur:   erreur   || null
        });
    });
});

// ═══════════════════════════════════════════════════════════════════════
//  AJOUTER
// ═══════════════════════════════════════════════════════════════════════
app.get('/ajouter', (req, res) => {
    res.render('ajouter', { erreur: null });
});

app.post('/ajouter', (req, res) => {
    const { titre, description, responsable_nom, responsable_prenom, priorite, date_limite } = req.body;

    if (!titre || !responsable_nom || !responsable_prenom || !date_limite) {
        return res.render('ajouter', { erreur: 'Tous les champs obligatoires (*) doivent être remplis.' });
    }

    const date_creation = new Date().toISOString().slice(0, 10);

    const sql = `INSERT INTO tache 
        (titre, description, responsable_nom, responsable_prenom, priorite, statut, date_creation, date_limite)
        VALUES (?, ?, ?, ?, ?, 'à faire', ?, ?)`;

    db.query(sql, [titre, description, responsable_nom, responsable_prenom, priorite, date_creation, date_limite], (err) => {
        if (err) return res.render('ajouter', { erreur: 'Erreur enregistrement : ' + err.message });
        res.redirect('/');
    });
});

// ═══════════════════════════════════════════════════════════════════════
//  MODIFIER  (interdit si terminée)
// ═══════════════════════════════════════════════════════════════════════
app.get('/modifier/:id', (req, res) => {
    db.query('SELECT * FROM tache WHERE id = ?', [req.params.id], (err, rows) => {
        if (err || rows.length === 0) return res.redirect('/');
        if (rows[0].statut === 'terminée') return res.redirect('/?erreur=terminee');
        res.render('modifier', { tache: rows[0], erreur: null });
    });
});

app.post('/modifier/:id', (req, res) => {
    const { titre, description, responsable_nom, responsable_prenom, priorite, date_limite } = req.body;

    if (!titre || !responsable_nom || !responsable_prenom || !date_limite) {
        return db.query('SELECT * FROM tache WHERE id = ?', [req.params.id], (e, rows) => {
            res.render('modifier', { tache: rows[0], erreur: 'Tous les champs obligatoires (*) doivent être remplis.' });
        });
    }

    db.query('SELECT statut FROM tache WHERE id = ?', [req.params.id], (err, rows) => {
        if (err || rows.length === 0) return res.redirect('/');
        if (rows[0].statut === 'terminée') return res.redirect('/?erreur=terminee');

        const sql = `UPDATE tache 
            SET titre=?, description=?, responsable_nom=?, responsable_prenom=?, priorite=?, date_limite=?
            WHERE id=?`;

        db.query(sql, [titre, description, responsable_nom, responsable_prenom, priorite, date_limite, req.params.id], (err2) => {
            if (err2) return res.redirect('/');
            res.redirect('/');
        });
    });
});

// ═══════════════════════════════════════════════════════════════════════
//  CHANGER STATUT :  à faire → en cours → terminée
// ═══════════════════════════════════════════════════════════════════════
app.get('/statut/:id', (req, res) => {
    db.query('SELECT statut FROM tache WHERE id = ?', [req.params.id], (err, rows) => {
        if (err || rows.length === 0) return res.redirect('/');

        const actuel = rows[0].statut;
        if (actuel === 'terminée') return res.redirect('/');

        const prochain = actuel === 'à faire' ? 'en cours' : 'terminée';

        db.query('UPDATE tache SET statut = ? WHERE id = ?', [prochain, req.params.id], () => {
            res.redirect('/');
        });
    });
});

// ═══════════════════════════════════════════════════════════════════════
//  SUPPRIMER
// ═══════════════════════════════════════════════════════════════════════
app.get('/supprimer/:id', (req, res) => {
    db.query('DELETE FROM tache WHERE id = ?', [req.params.id], () => res.redirect('/'));
});

// ═══════════════════════════════════════════════════════════════════════
//  TABLEAU DE BORD
// ═══════════════════════════════════════════════════════════════════════
app.get('/dashboard', (req, res) => {
    db.query('SELECT * FROM tache', (err, taches) => {
        if (err) return res.status(500).send('Erreur : ' + err.message);

        const total       = taches.length;
        const terminees   = taches.filter(t => t.statut === 'terminée').length;
        const enCours     = taches.filter(t => t.statut === 'en cours').length;
        const aFaire      = taches.filter(t => t.statut === 'à faire').length;
        const enRetard    = taches.filter(t => estEnRetard(t)).length;
        const pourcentage = total > 0 ? Math.round((terminees / total) * 100) : 0;
        const haute       = taches.filter(t => t.priorite === 'haute').length;
        const moyenne     = taches.filter(t => t.priorite === 'moyenne').length;
        const basse       = taches.filter(t => t.priorite === 'basse').length;

        res.render('dashboard', { total, terminees, enCours, aFaire, enRetard, pourcentage, haute, moyenne, basse });
    });
});

// ─── Démarrage ──────────────────────────────────────────────────────────────
app.listen(3000, () => {
    console.log('Server is running on http://localhost:3000');
});