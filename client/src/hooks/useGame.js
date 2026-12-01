import { useCallback, useEffect, useReducer, useRef } from 'react'
import { io } from 'socket.io-client'
import { API_URL, getAccessToken } from '../api/client'

// Socket.IO lives next to the API: same origin through nginx/Vite proxy, or the API host in a split deployment.
const SOCKET_URL = API_URL.startsWith('http') ? API_URL : window.location.origin

const initial = {
  phase: 'connecting', // connecting | lobby | question | reveal | finished | error | kicked
  connected: false,
  error: '',
  pin: null,
  gameId: null,
  quizTitle: '',
  players: [],
  total: 0,
  index: -1,
  question: null,
  deadline: 0,
  durationMs: 0,
  answered: false,
  answeredCount: 0,
  connectedPlayers: 0,
  reveal: null,
  result: null,
  leaderboard: [],
  you: null,
}

function applySnapshot(state, s) {
  const next = {
    ...state,
    phase: s.state,
    pin: s.pin,
    gameId: s.gameId,
    quizTitle: s.quizTitle,
    players: s.players,
    total: s.total,
    index: s.index,
    question: s.question || null,
    deadline: s.remainingMs ? Date.now() + s.remainingMs : 0,
    durationMs: s.durationMs || 0,
    answered: !!s.answered,
    answeredCount: s.answeredCount || 0,
    reveal: s.reveal || null,
    result: s.result || null,
    leaderboard: s.leaderboard || s.reveal?.leaderboard || state.leaderboard,
    you: s.you || state.you,
    error: '',
  }
  return next
}

function reducer(state, action) {
  switch (action.type) {
    case 'connected':
      return { ...state, connected: true }
    case 'disconnected':
      return { ...state, connected: false }
    case 'snapshot':
      return applySnapshot(state, action.snapshot)
    case 'error':
      return { ...state, phase: 'error', error: action.message }
    case 'lobby':
      return { ...state, players: action.players }
    case 'questionStart':
      return {
        ...state,
        phase: 'question',
        index: action.index,
        total: action.total,
        question: action.question,
        durationMs: action.durationMs,
        deadline: Date.now() + action.remainingMs,
        answered: false,
        answeredCount: 0,
        reveal: null,
        result: null,
      }
    case 'answered':
      return { ...state, answered: true }
    case 'answerCount':
      return { ...state, answeredCount: action.answered, connectedPlayers: action.total }
    case 'questionEnd':
      return { ...state, phase: 'reveal', reveal: action.payload, leaderboard: action.payload.leaderboard, deadline: 0 }
    case 'answerResult':
      return { ...state, result: action.payload, you: state.you ? { ...state.you, score: action.payload.score, rank: action.payload.rank } : state.you }
    case 'leaderboard':
      return { ...state, leaderboard: action.leaderboard }
    case 'finished':
      return { ...state, phase: 'finished', leaderboard: action.leaderboard, deadline: 0 }
    case 'kicked':
      return { ...state, phase: 'kicked' }
    default:
      return state
  }
}

const HOST_ERRORS = {
  forbidden: 'Это не ваша игра',
  unauthorized: 'Войдите в аккаунт, чтобы вести игру',
  not_found: 'Игра не найдена или уже завершена',
}

const storageKey = (pin) => `quizlive:player:${pin}`
const readStored = (pin) => {
  try {
    return JSON.parse(sessionStorage.getItem(storageKey(pin)) || 'null')
  } catch {
    return null
  }
}

/**
 * Connects to a game as the host ({ role: 'host', gameId }) or as a player ({ role: 'player', pin, nickname }).
 * Returns the live game state and the actions available to that role. Reconnects automatically and
 * restores the session (host: by account, player: by the token kept in sessionStorage).
 */
export default function useGame({ role, gameId, pin, nickname }) {
  const [state, dispatch] = useReducer(reducer, initial)
  const socketRef = useRef(null)

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: getAccessToken() }),
      reconnectionDelayMax: 3000,
    })
    socketRef.current = socket

    const join = () => {
      if (role === 'host') {
        socket.emit('host:join', { gameId }, (res) => {
          if (res?.ok) dispatch({ type: 'snapshot', snapshot: res.snapshot })
          else dispatch({ type: 'error', message: HOST_ERRORS[res?.code] || res?.error || 'Не удалось подключиться к игре' })
        })
      } else {
        const stored = readStored(pin)
        socket.emit('player:join', { pin, nickname: stored?.nickname || nickname, playerToken: stored?.token }, (res) => {
          if (res?.ok) {
            sessionStorage.setItem(storageKey(pin), JSON.stringify({ token: res.playerToken, nickname: res.snapshot.you.nickname }))
            dispatch({ type: 'snapshot', snapshot: res.snapshot })
          } else {
            dispatch({ type: 'error', message: res?.error || 'Не удалось войти в игру' })
          }
        })
      }
    }

    socket.on('connect', () => {
      dispatch({ type: 'connected' })
      join()
    })
    socket.on('disconnect', () => dispatch({ type: 'disconnected' }))
    socket.on('connect_error', () => dispatch({ type: 'disconnected' }))
    socket.on('lobby:update', (p) => dispatch({ type: 'lobby', players: p.players }))
    socket.on('question:start', (p) => dispatch({ type: 'questionStart', ...p }))
    socket.on('answer:count', (p) => dispatch({ type: 'answerCount', ...p }))
    socket.on('question:end', (p) => dispatch({ type: 'questionEnd', payload: p }))
    socket.on('answer:result', (p) => dispatch({ type: 'answerResult', payload: p }))
    socket.on('leaderboard:update', (p) => dispatch({ type: 'leaderboard', leaderboard: p.leaderboard }))
    socket.on('game:finished', (p) => dispatch({ type: 'finished', leaderboard: p.leaderboard }))
    socket.on('player:kicked', () => {
      sessionStorage.removeItem(storageKey(pin))
      dispatch({ type: 'kicked' })
      socket.close()
    })

    return () => socket.close()
  }, [role, gameId, pin, nickname])

  const emit = useCallback(
    (event, payload) =>
      new Promise((resolve) => {
        const socket = socketRef.current
        if (!socket) return resolve({ ok: false, error: 'Нет соединения' })
        return socket.timeout(5000).emit(event, payload || {}, (err, res) => resolve(err ? { ok: false, error: 'Нет ответа от сервера' } : res))
      }),
    [],
  )

  const submitAnswer = useCallback(
    async (optionIds) => {
      const res = await emit('answer:submit', { questionId: state.question?.id, optionIds })
      if (res.ok) dispatch({ type: 'answered' })
      return res
    },
    [emit, state.question],
  )

  return {
    state,
    submitAnswer,
    start: () => emit('game:start'),
    next: () => emit('question:next'),
    endQuestion: () => emit('question:end'),
    finish: () => emit('game:finish'),
    kick: (playerId) => emit('player:kick', { playerId }),
  }
}
