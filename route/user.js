const express = require('express');
const router = express.Router();
const db = require('../config/db');


router.get('/', (req,res ) => {
    db.query('select * from tache', (erreur,resultat ) => {
        if(erreur){
            return res.status(500).json(erreur);
        }
        res.json(resultat);
    })
});
module.exports = router;