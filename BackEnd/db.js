const mysql = require('mysql2');


const db = mysql.createConnection({
  host: 'localhost',     
  user: 'rmk_user',        
  password: 'rmk_password_123',  
  database: 'food'  
});

db.connect((err) => {
  if (err) {
    console.error('Error connecting to the database:', err);
    return;
  }
  console.log('Connected to the MySQL database.');
});

module.exports = db;
