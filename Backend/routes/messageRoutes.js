const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const Message = require('../models/Message');
const Connection = require('../models/Connection');

// Get messages for a connection
router.get('/:connectionId', protect, async (req, res) => {
  try {
    const { connectionId } = req.params;
    
    // Verify user is part of this connection
    const connection = await Connection.findById(connectionId);
    
    if (!connection) {
      return res.status(404).json({ success: false, message: 'Connection not found' });
    }
    
    // Check if user is either the NGO or artisan in this connection
    const isNgo = connection.ngo.toString() === req.user._id.toString();
    const isArtisan = connection.artisan.toString() === req.user._id.toString();
    
    if (!isNgo && !isArtisan) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    
    const messages = await Message.find({ connection: connectionId, isDeleted: false })
      .populate('sender', 'name email role')
      .populate('receiver', 'name email role')
      .sort({ createdAt: 1 });
    
    // Mark messages as read for the current user
    await Message.updateMany(
      {
        connection: connectionId,
        receiver: req.user._id,
        readBy: { $ne: req.user._id }
      },
      {
        $addToSet: { readBy: req.user._id }
      }
    );
    
    res.json({ success: true, data: messages });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Send a message
router.post('/', protect, async (req, res) => {
  try {
    const { connectionId, content } = req.body;
    
    if (!connectionId || !content) {
      return res.status(400).json({ success: false, message: 'ConnectionId and content required' });
    }
    
    // Verify connection exists and user is part of it
    const connection = await Connection.findById(connectionId);
    
    if (!connection) {
      return res.status(404).json({ success: false, message: 'Connection not found' });
    }
    
    if (connection.status !== 'accepted') {
      return res.status(403).json({ success: false, message: 'Can only message accepted connections' });
    }
    
    const isNgo = connection.ngo.toString() === req.user._id.toString();
    const isArtisan = connection.artisan.toString() === req.user._id.toString();
    
    if (!isNgo && !isArtisan) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    
    // Determine receiver
    const receiver = isNgo ? connection.artisan : connection.ngo;
    
    const message = await Message.create({
      connection: connectionId,
      sender: req.user._id,
      receiver,
      content,
    });
    
    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name email role')
      .populate('receiver', 'name email role');
    
    res.status(201).json({ success: true, data: populatedMessage });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Edit message
router.put('/:messageId', protect, async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;
    
    if (!content) {
      return res.status(400).json({ success: false, message: 'Content required' });
    }
    
    const message = await Message.findById(messageId);
    
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }
    
    if (message.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    
    if (message.isDeleted) {
      return res.status(400).json({ success: false, message: 'Cannot edit deleted message' });
    }
    
    message.content = content;
    message.isEdited = true;
    message.editedAt = Date.now();
    await message.save();
    
    const populatedMessage = await Message.findById(message._id)
      .populate('sender', 'name email role')
      .populate('receiver', 'name email role');
    
    res.json({ success: true, data: populatedMessage });
  } catch (error) {
    console.error('Edit message error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete message
router.delete('/:messageId', protect, async (req, res) => {
  try {
    const { messageId } = req.params;
    
    const message = await Message.findById(messageId);
    
    if (!message) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }
    
    if (message.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: 'Not authorized' });
    }
    
    message.isDeleted = true;
    message.deletedAt = Date.now();
    await message.save();
    
    res.json({ success: true, message: 'Message deleted' });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
