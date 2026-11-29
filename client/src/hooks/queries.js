import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { questionApi, quizApi } from '../api/client'
import { useAuth } from '../context/AuthContext'

// Responses are cached per signed-in user (answers/drafts depend on who is asking).
const useUserKey = () => useAuth().user?.id ?? 'anon'

export function useQuizzes(filters) {
  const uid = useUserKey()
  return useQuery({
    queryKey: ['quizzes', uid, filters],
    queryFn: () => quizApi.list(filters),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}

export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: quizApi.categories, staleTime: 5 * 60_000 })
}

export function useQuiz(id) {
  const uid = useUserKey()
  return useQuery({ queryKey: ['quiz', uid, String(id)], queryFn: () => quizApi.get(id), enabled: !!id, staleTime: 30_000 })
}

export function useQuizMutations() {
  const qc = useQueryClient()
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['quizzes'] })
    qc.invalidateQueries({ queryKey: ['quiz'] })
    qc.invalidateQueries({ queryKey: ['categories'] })
    qc.invalidateQueries({ queryKey: ['stats'] })
  }
  return {
    create: useMutation({ mutationFn: quizApi.create, onSuccess: refresh }),
    update: useMutation({ mutationFn: ({ id, body }) => quizApi.update(id, body), onSuccess: refresh }),
    remove: useMutation({ mutationFn: quizApi.remove, onSuccess: refresh }),
    addQuestion: useMutation({ mutationFn: ({ quizId, body }) => questionApi.create(quizId, body), onSuccess: refresh }),
    updateQuestion: useMutation({ mutationFn: ({ id, body }) => questionApi.update(id, body), onSuccess: refresh }),
    // Optimization: optimistic update — the question disappears from the editor at once,
    // without waiting for the server; on error the cached quiz is restored.
    removeQuestion: useMutation({
      mutationFn: questionApi.remove,
      onMutate: async (questionId) => {
        await qc.cancelQueries({ queryKey: ['quiz'] })
        const snapshot = qc.getQueriesData({ queryKey: ['quiz'] })
        qc.setQueriesData({ queryKey: ['quiz'] }, (quiz) =>
          quiz?.questions ? { ...quiz, questions: quiz.questions.filter((q) => q.id !== questionId) } : quiz,
        )
        return { snapshot }
      },
      onError: (_err, _id, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
      onSettled: refresh,
    }),
  }
}
