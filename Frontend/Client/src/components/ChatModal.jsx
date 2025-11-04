import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { X, Send, Edit2, Trash2, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import io from 'socket.io-client';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5111/api';
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5111';

const ChatModal = ({ connection, onClose }) => {
  const { userInfo } = useSelector((state) => state.auth);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [socket, setSocket] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editText, setEditText] = useState('');
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    // Initialize socket
    const newSocket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
    });

    newSocket.on('connect', () => {
      console.log('Connected to socket:', newSocket.id);
      newSocket.emit('register', userInfo._id);
      newSocket.emit('join-connection', connection._id);
    });

    newSocket.on('receive-message', (message) => {
      setMessages((prev) => [...prev, message]);
    });

    newSocket.on('message-edited', (editedMessage) => {
      setMessages((prev) =>
        prev.map((msg) =>
          msg._id === editedMessage._id ? editedMessage : msg
        )
      );
    });

    newSocket.on('message-deleted', (messageId) => {
      setMessages((prev) => prev.filter((msg) => msg._id !== messageId));
    });

    newSocket.on('user-typing', (userId) => {
      if (userId !== userInfo._id) {
        setIsTyping(true);
      }
    });

    newSocket.on('user-stop-typing', (userId) => {
      if (userId !== userInfo._id) {
        setIsTyping(false);
      }
    });

    setSocket(newSocket);

    // Fetch existing messages
    fetchMessages();

    return () => {
      newSocket.disconnect();
    };
  }, [connection._id]);

  const fetchMessages = async () => {
    try {
      const response = await axios.get(
        `${API_URL}/messages/${connection._id}`,
        {
          headers: { Authorization: `Bearer ${userInfo.token}` },
        }
      );
      if (response.data.success) {
        setMessages(response.data.data);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    try {
      const response = await axios.post(
        `${API_URL}/messages`,
        {
          connectionId: connection._id,
          content: newMessage,
        },
        {
          headers: { Authorization: `Bearer ${userInfo.token}` },
        }
      );

      if (response.data.success) {
        socket.emit('send-message', {
          connectionId: connection._id,
          message: response.data.data,
        });
        setMessages(prev => [...prev, response.data.data]);
        setNewMessage('');
        handleStopTyping();
      }
    } catch (error) {
      console.error('Error sending message:', error);
      alert(error.response?.data?.message || 'Failed to send message');
    }
  };

  const handleEditMessage = async (messageId) => {
    if (!editText.trim()) return;

    try {
      const response = await axios.put(
        `${API_URL}/messages/${messageId}`,
        { content: editText },
        {
          headers: { Authorization: `Bearer ${userInfo.token}` },
        }
      );

      if (response.data.success) {
        socket.emit('edit-message', {
          connectionId: connection._id,
          message: response.data.data,
        });
        setMessages(prev =>
          prev.map(msg => msg._id === messageId ? response.data.data : msg)
        );
        setEditingMessageId(null);
        setEditText('');
      }
    } catch (error) {
      console.error('Error editing message:', error);
      alert(error.response?.data?.message || 'Failed to edit message');
    }
  };

  const handleDeleteMessage = async (messageId) => {
    try {
      await axios.delete(`${API_URL}/messages/${messageId}`, {
        headers: { Authorization: `Bearer ${userInfo.token}` },
      });

      socket.emit('delete-message', {
        connectionId: connection._id,
        messageId,
      });
      setMessages(prev => prev.filter(msg => msg._id !== messageId));
    } catch (error) {
      console.error('Error deleting message:', error);
      alert(error.response?.data?.message || 'Failed to delete message');
    }
  };

  const handleTyping = () => {
    socket.emit('typing', {
      connectionId: connection._id,
      userId: userInfo._id,
    });

    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      handleStopTyping();
    }, 2000);
  };

  const handleStopTyping = () => {
    socket.emit('stop-typing', {
      connectionId: connection._id,
      userId: userInfo._id,
    });
  };

  // Determine the other user's name with better fallback
  const getOtherUserName = () => {
    if (!connection) return 'User';
    
    if (userInfo.role === 'ngo') {
      // NGO viewing artisan
      return connection.artisan?.name || 
             connection.artisanProfile?.user?.name || 
             'Artisan';
    } else {
      // Artisan viewing NGO
      return connection.ngo?.name || 
             connection.ngoProfile?.organizationName || 
             'NGO';
    }
  };

  const otherUserName = getOtherUserName();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 p-6 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-white">{otherUserName}</h2>
            <p className="text-white/80 text-sm">
              {userInfo.role === 'ngo' ? 'Artisan' : 'NGO'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-white hover:bg-white/20 p-2 rounded-lg transition"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-gradient-to-br from-indigo-50 to-pink-50">
          <AnimatePresence>
            {messages.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="flex flex-col items-center justify-center h-full"
              >
                <MessageCircle className="w-16 h-16 text-gray-300 mb-3" />
                <p className="text-gray-500 text-sm">
                  No messages yet. Start the conversation!
                </p>
              </motion.div>
            ) : (
              messages.map((message) => (
                <motion.div
                  key={message._id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ duration: 0.3 }}
                  className={`flex gap-4 ${
                    message.sender._id === userInfo._id || message.sender === userInfo._id
                      ? 'justify-end'
                      : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[75%] rounded-2xl p-4 shadow-md ${
                      message.sender._id === userInfo._id || message.sender === userInfo._id
                        ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white'
                        : 'bg-white text-gray-900'
                    }`}
                  >
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">
                      {message.content}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span
                        className={`text-xs ${
                          message.sender._id === userInfo._id || message.sender === userInfo._id
                            ? 'text-white/70'
                            : 'text-gray-500'
                        }`}
                      >
                        {new Date(message.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {message.isEdited && ' (edited)'}
                      </span>
                      {(message.sender._id === userInfo._id || message.sender === userInfo._id) && message.readBy && message.readBy.length > 1 && (
                        <span className="text-xs text-white/90">✓✓</span>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))
            )}
            <div ref={messagesEndRef} />
          </AnimatePresence>

          {isTyping && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="flex items-center gap-2 mt-4"
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-600 to-[#783be8] flex items-center justify-center text-white font-bold">
                {otherUserName.charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 rounded-2xl p-3 bg-white shadow-md">
                <div className="flex gap-2">
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{
                      duration: 0.6,
                      repeat: Infinity,
                      repeatType: 'reverse',
                    }}
                    className="w-2.5 h-2.5 rounded-full bg-[#783be8]"
                  />
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{
                      duration: 0.6,
                      repeat: Infinity,
                      repeatType: 'reverse',
                      delay: 0.2,
                    }}
                    className="w-2.5 h-2.5 rounded-full bg-[#783be8]"
                  />
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{
                      duration: 0.6,
                      repeat: Infinity,
                      repeatType: 'reverse',
                      delay: 0.4,
                    }}
                    className="w-2.5 h-2.5 rounded-full bg-[#783be8]"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSendMessage}
          className="p-4 border-t flex gap-3 bg-gradient-to-r from-indigo-50 via-purple-50 to-pink-50"
        >
          <input
            type="text"
            value={newMessage}
            onChange={(e) => {
              setNewMessage(e.target.value);
              handleTyping();
            }}
            placeholder="Type a message..."
            className="flex-1 px-4 py-3 rounded-full border focus:outline-none focus:ring-2 focus:ring-[#783be8] text-sm"
          />
          <button
            type="submit"
            disabled={!newMessage.trim()}
            className="w-14 h-14 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 flex items-center justify-center text-white disabled:opacity-50 hover:shadow-lg transition"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </motion.div>
    </motion.div>
  );
};

export default ChatModal;
