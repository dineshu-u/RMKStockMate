const mysql = require('mysql2');


const db = mysql.createConnection({
  host: 'localhost',     
  user: 'root',        
  password: '@Dinesh555',  
  database: 'food',
  allowPublicKeyRetrieval: true,  
});

db.connect((err) => {
  if (err) {
    console.error('Error connecting to the database:', err);
    return;
  }
  console.log('Connected to the MySQL database.');
});

module.exports = db;
