const mysql = require('mysql2');
const db = mysql.createConnection({
    host:'localhost',
    user: 'root',
    password :'mortalla',
    database : 'gestion_tache'
});
 
//verification de connection
db.connect(err => {
    if(err){
        console.log("erreur", err);
        return;
    }
    console.log('Connecter a mysql');
});

module.exports = db;