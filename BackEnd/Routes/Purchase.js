var express = require('express');
const db = require('../db');
var router = express.Router();
router.get('/getItems', async (req, res) => {
    try {
      console.log("working");
      const [rows] = await db.promise().query('SELECT item,category FROM category ORDER BY item');
      res.status(200).json(rows);
    } catch (error) {
      console.error('Error fetching items:', error);
      res.status(500).json({ message: 'Internal server error' });
    }
  });
  router.post('/getCategoryVendor', async (req, res) => {
    const { item } = req.body;
  
    if (!item) {
      return res.status(400).json({ message: 'Item is required' });
    }
    try {
      const [rows] = await db.promise().query('SELECT category FROM category WHERE item = ?', [item]);
      res.status(200).json(rows);
    } catch (error) {
      console.error('Error fetching category:', error);
      res.status(500).json({ message: 'Internal server error' });
    }
  });
  router.post('/add', async (req, res) => {
    console.log("Processing request...");
    const arr = req.body.arr; 
    console.log(arr);
    const date = req.body.date;
  
    try {
      for (let item of arr) {  
        const { item: itemName, category, quantity, amount, totalAmount } = item;
        const purchaseQuantity = Number(quantity) || 0;
        const amountkg = Number(amount) || 0;
        const total = Number(totalAmount) || 0;
        
        console.log(itemName, purchaseQuantity, amountkg, total, date);
  
        // Fetch current record for the item
        const [rows] = await db.promise().query(
          `SELECT id, quantity FROM current WHERE item = ? ORDER BY date DESC LIMIT 1`, 
          [itemName]
        );
  
        let currentQuantity = 0;
        let currentId = null;
  
        if (rows.length > 0) {
          currentQuantity = rows[0].quantity;
          currentId = rows[0].id;
        }
        
        const finalQuantity = currentQuantity + purchaseQuantity;
  
        // Insert into purchase table
        await db.promise().query(
          `INSERT INTO purchase (item, category, quantity, amountkg, amount, date) VALUES (?, ?, ?, ?, ?, ?)`,
          [itemName, category, purchaseQuantity, amountkg, total, date]
        );
  
        // Check if the item exists in the current table
        if (currentId) {
          // Update the existing record in the current table
          await db.promise().query(
            `UPDATE current SET quantity = ?, date = ? WHERE id = ?`,
            [finalQuantity, date, currentId]
          );
        } else {
          // Insert a new record into the current table
          await db.promise().query(
            `INSERT INTO current (item, category, quantity, date) VALUES (?, ?, ?, ?)`,
            [itemName, category, finalQuantity, date]
          );
        }
       await db.promise().query(
          `INSERT INTO closingstock (item, quantity, date, category) VALUES (?, ?, ?, ?)`,
          [itemName, finalQuantity, date, category]
        );
      }
  
      res.send("Items processed successfully");
    } catch (error) {
      console.error("Error processing request:", error);
      res.status(500).send("An error occurred");
    }
  });
  
  
    
  // GET /purchase/recent?limit=30&search=&date=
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
        `SELECT id, item, category, quantity, amountkg, amount, DATE_FORMAT(date, '%Y-%m-%d') AS date
         FROM purchase ${whereSql}
         ORDER BY date DESC, id DESC
         LIMIT ?`,
        [...params, limit]
      );
      res.json(rows);
    } catch (error) {
      console.error('Error fetching recent purchases:', error);
      res.status(500).json({ message: 'Failed to fetch recent purchases.' });
    }
  });

  // PUT /purchase/:id (transactional stock update)
  router.put('/:id', async (req, res) => {
    const { item, category, quantity, amountkg, amount, date } = req.body || {};
    const newQty = Number(quantity);
    const newAmtKg = Number(amountkg ?? 0);
    const newAmt = Number(amount ?? newQty * newAmtKg);
    if (!item || !date || !Number.isFinite(newQty) || newQty < 0) {
      return res.status(400).json({ message: 'Valid item, date, and non-negative quantity are required.' });
    }

    const conn = db.promise();
    try {
      await conn.query('START TRANSACTION');
      const [oldRows] = await conn.query('SELECT * FROM purchase WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [req.params.id]);
      if (!oldRows.length) {
        await conn.query('ROLLBACK');
        return res.status(404).json({ message: 'Purchase record not found.' });
      }
      const oldRow = oldRows[0];
      const oldItem = oldRow.item;
      const oldQty = Number(oldRow.quantity || 0);

      if (oldItem === item) {
        const delta = newQty - oldQty;
        if (delta < 0) {
          const [upd] = await conn.query(
            'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
            [Math.abs(delta), item, Math.abs(delta)]
          );
          if (upd.affectedRows === 0) {
            await conn.query('ROLLBACK');
            return res.status(400).json({ message: 'Cannot reduce purchase: stock already dispatched.' });
          }
        } else if (delta > 0) {
          await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [delta, item]);
        }
      } else {
        const [subOld] = await conn.query(
          'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
          [oldQty, oldItem, oldQty]
        );
        if (subOld.affectedRows === 0) {
          await conn.query('ROLLBACK');
          return res.status(400).json({ message: 'Cannot change item: original purchase stock already dispatched.' });
        }
        await conn.query('UPDATE current SET quantity = quantity + ? WHERE item = ?', [newQty, item]);
      }

      await conn.query(
        'UPDATE purchase SET item = ?, category = ?, quantity = ?, amountkg = ?, amount = ?, date = ? WHERE id = ? AND deleted_at IS NULL',
        [item, category || oldRow.category, newQty, newAmtKg, newAmt, date, req.params.id]
      );
      await conn.query('COMMIT');
      res.json({ message: 'Purchase updated successfully.' });
    } catch (error) {
      await conn.query('ROLLBACK');
      console.error('Error updating purchase:', error);
      res.status(500).json({ message: 'Failed to update purchase.' });
    }
  });

  // DELETE /purchase/:id (transactional stock rollback + SOFT delete:
  // the row moves to Recently Deleted for 30 days instead of being
  // removed, so Undo/restore can reverse this exact stock adjustment.
  // Permanent removal later (utils/trash.js) does not touch stock again.)
  router.delete('/:id', async (req, res) => {
    const conn = db.promise();
    try {
      await conn.query('START TRANSACTION');
      const [oldRows] = await conn.query('SELECT * FROM purchase WHERE id = ? AND deleted_at IS NULL FOR UPDATE', [req.params.id]);
      if (!oldRows.length) {
        await conn.query('ROLLBACK');
        return res.status(404).json({ message: 'Purchase record not found.' });
      }
      const oldRow = oldRows[0];
      const oldQty = Number(oldRow.quantity || 0);
      const [sub] = await conn.query(
        'UPDATE current SET quantity = quantity - ? WHERE item = ? AND quantity >= ?',
        [oldQty, oldRow.item, oldQty]
      );
      if (sub.affectedRows === 0) {
        await conn.query('ROLLBACK');
        return res.status(400).json({ message: 'Cannot delete purchase: stock already dispatched.' });
      }
      await conn.query('UPDATE purchase SET deleted_at = NOW() WHERE id = ? AND deleted_at IS NULL', [req.params.id]);
      await conn.query('COMMIT');
      res.json({ message: 'Purchase deleted successfully.', id: oldRow.id, type: 'purchase' });
    } catch (error) {
      await conn.query('ROLLBACK');
      console.error('Error deleting purchase:', error);
      res.status(500).json({ message: 'Failed to delete purchase.' });
    }
  });

  module.exports=router;