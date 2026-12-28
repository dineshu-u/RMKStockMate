const express = require('express');
const mysql = require("mysql2");
const db = require('../db'); 

const router = express.Router();

router.get('/retrieve', async (req, res) => {
  try {
    const [items] = await db.promise().query('SELECT item FROM category ORDER BY item;');
    res.status(200).send(items);
  } catch (error) {
    console.error('Error fetching items:', error);
    res.status(500).send('Internal Server Error');
  }
});
router.post('/getQuantity', async (req, res) => {
    try {
        const item = req.body.itemName;
        const [rows] = await db.promise().query('SELECT quantity FROM current WHERE item = ? LIMIT 1', [item]);
        
        if (rows.length > 0) {
            const quantity = rows[0].quantity; 
            res.json({ quantity });
        } else {
            res.json({ quantity: null }); 
        }
    } catch (error) {
        console.error('Error fetching quantity:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

router.post('/updateDispatch', async (req, res) => {
    console.log(req.body);
  const arr = req.body.ItemArray;
  
  if (!Array.isArray(arr) || arr.length === 0) {
      return res.status(400).json({ error: 'Invalid or empty ItemArray' });
  }

  try {
      
      await db.promise().query('START TRANSACTION');

      
      const queries = [];

      for (const item of arr) {
          const { ItemName, CurrentQuantity, RMK, RMD, RMKCET, SCHOOL, DATE } = item;

          
          const [categoryResult] = await db.promise().query(
              'SELECT category FROM category WHERE item = ? LIMIT 1',
              [ItemName]
          );
          const category = categoryResult[0] ? categoryResult[0].category : null;

          
          queries.push({
              sql: `INSERT INTO dispatch1 (item, RMK, RMD, RMKCET, RMKSCHOOL, date, category)
                    VALUES (?, ?, ?, ?, ?, ?, ?)`,
              values: [ItemName, RMK, RMD, RMKCET, SCHOOL, DATE, category, ItemName, DATE]
          });

          
          queries.push({
              sql: 'UPDATE current SET quantity = ? WHERE item = ?',
              values: [CurrentQuantity, ItemName]
          });

          
          queries.push({
              sql: 'INSERT INTO closingstock (item, quantity, date, category) VALUES (?, ?, ?, ?)',
              values: [ItemName, CurrentQuantity, DATE, category]
          });
      }

      
      for (const query of queries) {
          await db.promise().query(query.sql, query.values);
      }

      
      await db.promise().query('COMMIT');
      res.json({ message: 'Dispatch updated successfully' });
  } catch (error) {
      await db.promise().query('ROLLBACK');
      console.error('Error updating dispatch:', error);
      res.status(500).json({ error: 'Internal Server Error' });
  }
});



// GET /dispatch/recent?limit=30&search=&date=
router.get('/recent', async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const date = String(req.query.date || '').trim();
    // Filtered queries scan the whole table in SQL (below, before LIMIT):
    // always use the max page so every match for that item/day is
    // returned, not just the latest 30 rows.
    const requestedLimit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 200);
    const limit = (search || date) ? 200 : requestedLimit;
    const where = ['deleted_at IS NULL'];
    const params = [];
    if (search) {
      where.push("(item LIKE ? OR category LIKE ? OR DATE_FORMAT(date, '%Y-%m-%d') LIKE ? OR DATE_FORMAT(date, '%d-%m-%Y') LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (date) {
      where.push("DATE_FORMAT(date, '%Y-%m-%d') = ?");
      params.push(date);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await db.promise().query(
      `SELECT id, item, RMK, RMD, RMKCET, RMKSCHOOL,
              (COALESCE(RMK,0) + COALESCE(RMD,0) + COALESCE(RMKCET,0) + COALESCE(RMKSCHOOL,0)) AS quantity,
              category, DATE_FORMAT(date, '%Y-%m-%d') AS date
       FROM dispatch1 ${whereSql}
       ORDER BY date DESC, id DESC
       LIMIT ?`,
      [...params, limit]
    );
    res.json(rows);
  } catch (error) {
    console.error('Error fetching recent dispatches:', error);
    res.status(500).json({ message: 'Failed to fetch recent dispatches.' });
  }
});

// PUT /dispatch/:id (transactional stock update on dispatch1)
router.put('/:id', async (req, res) => {
  const { item, RMK = 0, RMD = 0, RMKCET = 0, RMKSCHOOL = 0, category, date } = req.body || {};
  const nRMK = Number(RMK || 0);
  const nRMD = Number(RMD || 0);
  const nRMKCET = Number(RMKCET || 0);
  const nSchool = Number(RMKSCHOOL || 0);
  const newQty = nRMK + nRMD + nRMKCET + nSchool;
  if (!item || !date || !Number.isFinite(newQty) || newQty < 0) {
    return res.status(400).json({ message: 'Valid item, date, and non-negative total quantity are required.' });
  }

  const conn = db.promise();
  try {
    await conn.query('START TRANSACTION');
    const [oldRows] = await conn.query('SELECT * FROM dispatch1 WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [req.params.id]);
    if (!oldRows.length) {
      await conn.query('ROLLBACK');
      return res.status(404).json({ message: 'Dispatch record not found.' });
    }
    const oldRow = oldRows[0];
    const oldItem = oldRow.item;
    const oldQty =
      Number(oldRow.RMK || 0) +
      Number(oldRow.RMD || 0) +
      Number(oldRow.RMKCET || 0) +
      Number(oldRow.RMKSCHOOL || 0);

    if (oldItem === item) {
      const delta = newQty - oldQty;
      if (delta > 0) {
        const [upd] = await conn.query(
          'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
          [delta, item, delta]
        );
        if (upd.affectedRows === 0) {
          await conn.query('ROLLBACK');
          return res.status(400).json({ message: 'Insufficient stock for this dispatch increase.' });
        }
      } else if (delta < 0) {
        await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [Math.abs(delta), item]);
      }
    } else {
      await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [oldQty, oldItem]);
      const [subNew] = await conn.query(
        'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
        [newQty, item, newQty]
      );
      if (subNew.affectedRows === 0) {
        await conn.query('ROLLBACK');
        return res.status(400).json({ message: 'Insufficient stock for the newly selected item.' });
      }
    }

    await conn.query(
      'UPDATE dispatch1 SET item = ?, RMK = ?, RMD = ?, RMKCET = ?, RMKSCHOOL = ?, category = ?, date = ? WHERE id = ? AND deleted_at IS NULL',
      [item, nRMK, nRMD, nRMKCET, nSchool, category || oldRow.category, date, req.params.id]
    );
    await conn.query('COMMIT');
    res.json({ message: 'Dispatch updated successfully.' });
  } catch (error) {
    await conn.query('ROLLBACK');
    console.error('Error updating dispatch:', error);
    res.status(500).json({ message: 'Failed to update dispatch.' });
  }
});

// DELETE /dispatch/:id (transactional stock refund on dispatch1 +
// SOFT delete: the row moves to Recently Deleted for 30 days so
// Undo/restore can reverse this exact refund. Permanent removal later
// (utils/trash.js) does not touch stock again.)
router.delete('/:id', async (req, res) => {
  const conn = db.promise();
  try {
    await conn.query('START TRANSACTION');
    const [oldRows] = await conn.query('SELECT * FROM dispatch1 WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [req.params.id]);
    if (!oldRows.length) {
      await conn.query('ROLLBACK');
      return res.status(404).json({ message: 'Dispatch record not found.' });
    }
    const oldRow = oldRows[0];
    const oldQty =
      Number(oldRow.RMK || 0) +
      Number(oldRow.RMD || 0) +
      Number(oldRow.RMKCET || 0) +
      Number(oldRow.RMKSCHOOL || 0);
    await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [oldQty, oldRow.item]);
    await conn.query('UPDATE dispatch1 SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
    await conn.query('COMMIT');
    res.json({ message: 'Dispatch deleted successfully.', id: oldRow.id, type: 'dispatch' });
  } catch (error) {
    await conn.query('ROLLBACK');
    console.error('Error deleting dispatch:', error);
    res.status(500).json({ message: 'Failed to delete dispatch.' });
  }
});

module.exports = router;
