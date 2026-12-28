import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import api, { getApiError, getApiData } from '../../lib/api'
import { useLimitUpgrade } from '../../hooks/useLimitUpgrade'
import { PlusCircle, Trash, Edit, FileText, X, GripVertical, ListChecks } from 'lucide-react'
import taskTemplates from '../../data/taskTemplates.json'
import EmptyState from '../../components/ui/EmptyState'
import DateInput from '../../components/ui/DateInput'
import { useToast } from '../../components/ui/Toast'
import { useWedding } from '../../contexts/WeddingContext'
import { parseLocalDate } from '../../lib/dates'
import { formatLocaleDate, toIsoDateInputValue } from '../../utils/locale'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  useDroppable,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

// Task Card Component (Draggable)
function TaskCard({ task, onEdit, onDelete }) {
  const BASE_CURRENCY = 'CHF'
  const formatMoney = (amount, currency = BASE_CURRENCY) => {
    const n = Number(amount || 0)
    try {
      return new Intl.NumberFormat('de-CH', {
        style: 'currency',
        currency,
        currencyDisplay: 'code',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(Number.isFinite(n) ? n : 0)
    } catch {
      const safe = Number.isFinite(n) ? n : 0
      return `${currency} ${Math.round(safe)}`
    }
  }

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const priorityColors = {
    urgent: 'bg-red-100 text-red-800 border-red-300',
    high: 'bg-orange-100 text-orange-800 border-orange-300',
    medium: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    low: 'bg-green-100 text-green-800 border-green-300',
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-white rounded-lg shadow-sm border-2 border-gray-200 p-4 mb-3 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-start gap-2 flex-1">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            className="mt-0.5 p-1 rounded hover:bg-gray-100 cursor-grab active:cursor-grabbing touch-none"
            title="Drag to reorder"
            onClick={(e) => e.preventDefault()}
          >
            <GripVertical className="h-4 w-4 text-gray-400" />
          </button>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-gray-900 text-sm mb-1 line-clamp-2">{task.title}</h3>
            {task.description && (
              <p className="text-xs text-gray-600 line-clamp-2 mb-2">{task.description}</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <span className={`text-xs px-2 py-0.5 rounded border ${priorityColors[task.priority] || priorityColors.medium}`}>
          {task.priority}
        </span>
        {task.category && (
          <span className="text-xs text-gray-600 bg-gray-100 px-2 py-0.5 rounded">
            {task.category}
          </span>
        )}
      </div>

      {task.due_date && (
        <div className="text-xs text-gray-600 mb-2">
          Due: {formatLocaleDate(task.due_date)}
        </div>
      )}

      {(task.estimated_cost || task.actual_cost) && (
        <div className="text-xs text-gray-600 mb-2">
          {task.estimated_cost && `Est: ${formatMoney(task.estimated_cost)}`}
          {task.estimated_cost && task.actual_cost && ' • '}
          {task.actual_cost && `Act: ${formatMoney(task.actual_cost)}`}
        </div>
      )}

      {task.assigned_to && (
        <div className="text-xs text-gray-600 mb-2">
          Assigned: {task.assigned_to}
        </div>
      )}

      <div className="flex items-center justify-end gap-2 mt-3 pt-2 border-t border-gray-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onEdit(task)
          }}
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="text-blue-600 hover:text-blue-800 p-2 cursor-pointer rounded hover:bg-blue-50"
          aria-label={`Edit task ${task.title}`}
          title="Edit task"
        >
          <Edit className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            if (window.confirm('Are you sure you want to delete this task?')) {
              onDelete(task.id)
            }
          }}
          onPointerDownCapture={(e) => e.stopPropagation()}
          className="text-red-600 hover:text-red-800 p-2 cursor-pointer rounded hover:bg-red-50"
          aria-label={`Delete task ${task.title}`}
          title="Delete task"
        >
          <Trash className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

// Kanban Column Component
function KanbanColumn({ id, title, tasks, onEdit, onDelete }) {
  const { setNodeRef: setColumnRef, isOver: isColumnOver } = useDroppable({ 
    id: `column-${id}`,
    data: {
      type: 'column',
      status: id
    }
  })

  // Also make the content area droppable for better empty column detection
  const { setNodeRef: setContentRef, isOver: isContentOver } = useDroppable({
    id: id, // Use the status as ID for compatibility
    data: {
      type: 'column',
      status: id
    }
  })

  const isOver = isColumnOver || isContentOver

  return (
    <div 
      ref={setColumnRef}
      className={`flex-1 min-w-[280px] rounded-lg overflow-hidden bg-gray-50 border-2 transition-all ${
        isOver ? 'border-blue-400 bg-blue-50 ring-2 ring-blue-300' : 'border-gray-200'
      }`}
    >
      {/* Column Header */}
      <div className="bg-gray-100 border-b-2 border-gray-300 px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-900 text-lg">{title}</h2>
          <span className="bg-gray-300 text-gray-800 text-xs font-bold px-2.5 py-1 rounded-full">
            {tasks.length}
          </span>
        </div>
      </div>
      
      {/* Column Content Area - grayish background extends entire column */}
      <div 
        ref={setContentRef}
        className="bg-gray-50 min-h-[500px] p-3"
      >
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2 min-h-[400px]">
            {tasks.length === 0 ? (
              <div className={`text-center py-12 text-gray-400 text-sm border-2 border-dashed rounded-lg transition-colors ${
                isOver ? 'border-blue-400 bg-blue-100' : 'border-gray-300'
              }`}>
                Drop tasks here
              </div>
            ) : (
              tasks.map((task) => (
                <TaskCard key={task.id} task={task} onEdit={onEdit} onDelete={onDelete} />
              ))
            )}
          </div>
        </SortableContext>
      </div>
    </div>
  )
}

const TasksPage = () => {
  const queryClient = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [addingTemplate, setAddingTemplate] = useState(false)
  const toast = useToast()
  const { wedding, planMeets } = useWedding()
  const [activeId, setActiveId] = useState(null)
  
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 }, // prevent clicks from being interpreted as drags
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: 'medium',
    status: 'todo',
    due_date: '',
    category: '',
    assigned_to: '',
    estimated_cost: '',
    actual_cost: '',
    event_id: '',
    reminder_date: '',
  })

  const { data: tasks, isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => api.get('/tasks').then((res) => res.data),
  })

  const { data: events } = useQuery({
    queryKey: ['events'],
    queryFn: () => api.get('/events').then((res) => res.data),
    enabled: planMeets('premium'),
  })

  const [fieldErrors, setFieldErrors] = useState({})
  const { handleLimitError, limitModal } = useLimitUpgrade()

  const createTask = useMutation({
    mutationFn: (payload) => api.post('/tasks', payload),
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks'])
      setShowForm(false)
      setEditingTaskId(null)
      resetForm()
      setFieldErrors({})
      toast.success('Task created')
    },
    onError: (error) => {
      console.error('Error creating task:', error)
      if (handleLimitError(error)) return
      const errorData = getApiData(error)
      if (errorData?.errors) {
        setFieldErrors(errorData.errors)
      } else {
        setFieldErrors({ general: getApiError(error, 'Failed to create task. Please try again.') })
      }
    },
  })

  const editTask = useMutation({
    mutationFn: ({ id, payload }) => api.put(`/tasks/${id}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries(['tasks'])
      setShowForm(false)
      setEditingTaskId(null)
      setFormData({
        title: '',
        description: '',
        priority: 'medium',
        status: 'todo',
        due_date: '',
        category: '',
        assigned_to: '',
        estimated_cost: '',
        actual_cost: '',
        event_id: '',
        reminder_date: '',
      })
    },
    onError: (error) => {
      console.error('Error updating task:', error)
      toast.error(getApiError(error, 'Failed to update task. Please try again.'))
    },
  })

  const updateTask = useMutation({
    mutationFn: ({ id, data }) => api.put(`/tasks/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries(['tasks']),
  })

  const deleteTask = useMutation({
    mutationFn: (id) => api.delete(`/tasks/${id}`),
    onSuccess: () => queryClient.invalidateQueries(['tasks']),
  })

  const handleEdit = (task) => {
    setEditingTaskId(task.id)
    setFormData({
      title: task.title || '',
      description: task.description || '',
      priority: task.priority || 'medium',
      status: task.status || 'todo',
      due_date: task.due_date ? new Date(task.due_date).toISOString().split('T')[0] : '',
      category: task.category || '',
      assigned_to: task.assigned_to || '',
      estimated_cost: task.estimated_cost || '',
      actual_cost: task.actual_cost || '',
      event_id: task.event_id || '',
      reminder_date: task.reminder_date ? new Date(task.reminder_date).toISOString().slice(0, 16) : '',
    })
    setShowForm(true)
  }

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      priority: 'medium',
      status: 'todo',
      due_date: '',
      category: '',
      assigned_to: '',
      estimated_cost: '',
      actual_cost: '',
      event_id: '',
      reminder_date: '',
    })
    setEditingTaskId(null)
    setFieldErrors({})
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    setFieldErrors({})
    
    // Validate required fields
    const errors = {}
    if (!formData.title || !formData.title.trim()) {
      errors.title = 'Task title is required'
    }
    
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }
    
    const payload = {
      ...formData,
      title: formData.title.trim(),  // Trim whitespace
      description: formData.description?.trim() || '',
      category: formData.category?.trim() || '',
      assigned_to: formData.assigned_to?.trim() || '',
      estimated_cost: formData.estimated_cost ? parseFloat(formData.estimated_cost) : null,
      actual_cost: formData.actual_cost ? parseFloat(formData.actual_cost) : null,
      due_date: formData.due_date || null,
      event_id: formData.event_id ? parseInt(formData.event_id) : null,
      reminder_date: formData.reminder_date ? new Date(formData.reminder_date).toISOString() : null,
    }
    if (editingTaskId) {
      editTask.mutate({ id: editingTaskId, payload })
    } else {
      createTask.mutate(payload)
    }
  }

  const handleUpdate = (id, field, value) => {
    const data = field === 'estimated_cost' || field === 'actual_cost' 
      ? { [field]: value ? parseFloat(value) : null }
      : { [field]: value }
    updateTask.mutate({ id, data })
  }

  const handleDragStart = (event) => {
    setActiveId(event.active.id)
  }

  const handleDragEnd = (event) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) return

    const taskId = active.id
    const currentTask = tasks?.find(t => t.id === taskId)
    if (!currentTask) return
    
    // Check if dropped on a column (status) or another task
    let newStatus = null
    
    // Get the over data to check type
    const overData = over.data?.current
    
    // Priority 1: If dropped directly on a column (empty column or column area)
    if (overData?.type === 'column' && overData?.status) {
      newStatus = overData.status
    }
    // Priority 2: If over.id is a status column ID (for empty columns)
    else if (['todo', 'in_progress', 'completed', 'cancelled'].includes(over.id)) {
      newStatus = over.id
    }
    // Priority 3: If dropped on another task, find which column it's in
    else {
      const targetTask = tasks?.find(t => t.id === over.id)
      if (targetTask) {
        newStatus = targetTask.status
      }
    }

    // Only update if status changed and is valid
    if (newStatus && currentTask.status !== newStatus) {
      handleUpdate(taskId, 'status', newStatus)
    }
  }

  // Group tasks by status
  const tasksByStatus = {
    todo: (tasks || []).filter(t => t.status === 'todo'),
    in_progress: (tasks || []).filter(t => t.status === 'in_progress'),
    completed: (tasks || []).filter(t => t.status === 'completed'),
    cancelled: (tasks || []).filter(t => t.status === 'cancelled'),
  }

  const allTaskIds = tasks?.map(t => t.id) || []

  const handleAddFromTemplate = async (template) => {
    const weddingDate = parseLocalDate(wedding?.wedding_date)
    if (!weddingDate) {
      toast.error('Please set your wedding date in Settings first. The due dates are counted from it.', 6000)
      return
    }
    setAddingTemplate(true)
    let added = 0
    try {
      for (const task of template.tasks) {
        const due = new Date(weddingDate)
        due.setDate(due.getDate() + task.due_date_offset_days)
        await api.post('/tasks', {
          title: task.title,
          description: task.description || '',
          priority: task.priority || 'medium',
          status: 'todo',
          due_date: toIsoDateInputValue(due),
          category: task.category || '',
        })
        added += 1
      }
      setShowTemplates(false)
    } catch (error) {
      if (!handleLimitError(error)) toast.error(getApiError(error, 'Not all tasks could be added.'))
    } finally {
      setAddingTemplate(false)
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
      if (added) toast.success(`${added} tasks added`)
    }
  }

  return (
    <div>
      {limitModal}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Tasks</h1>
          <p className="text-gray-600 mt-1">Manage your wedding planning tasks</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowTemplates(true)}
            className="flex items-center gap-2 bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors"
          >
            <FileText className="h-5 w-5" />
            <span>Add from Template</span>
          </button>
          <button
            onClick={() => {
              resetForm()
              setShowForm(true)
            }}
            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
          >
            <PlusCircle className="h-5 w-5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Template Selection Modal */}
      {showTemplates && (
        <div className="fixed inset-0 bg-gray-200 bg-opacity-75 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-2xl font-bold text-gray-900">Task Templates</h2>
                <button
                  onClick={() => setShowTemplates(false)}
                  className="text-gray-500 hover:text-gray-700"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
              <div className="space-y-4">
                {taskTemplates.templates.map((template, index) => (
                  <div key={index} className="border rounded-lg p-4">
                    <h3 className="font-semibold text-lg mb-2">{template.name}</h3>
                    <p className="text-sm text-gray-600 mb-3">
                      {template.tasks.length} tasks
                    </p>
                    <ul className="text-sm text-gray-700 mb-4 space-y-1">
                      {template.tasks.slice(0, 3).map((task, i) => (
                        <li key={i}>• {task.title}</li>
                      ))}
                      {template.tasks.length > 3 && (
                        <li className="text-gray-500">... and {template.tasks.length - 3} more</li>
                      )}
                    </ul>
                    <button
                      onClick={() => handleAddFromTemplate(template)}
                      disabled={addingTemplate}
                      className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-60"
                    >
                      {addingTemplate ? 'Adding …' : 'Add all tasks'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-6 mb-6">
          <h2 className="text-xl font-semibold text-gray-900 mb-4">
            {editingTaskId ? 'Edit Task' : 'Create New Task'}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Title *</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => {
                  e.stopPropagation()
                  setFormData(prev => ({ ...prev, title: e.target.value }))
                }}
                onBlur={(e) => e.stopPropagation()}
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
                required
              />
              {fieldErrors.title && (
                <p className="text-red-600 text-sm mt-1">{fieldErrors.title}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Due Date</label>
              <DateInput
                value={formData.due_date}
                onChange={(value) => setFormData(prev => ({ ...prev, due_date: value }))}
                ariaLabel="Task due date"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Priority</label>
              <select
                value={formData.priority}
                onChange={(e) =>
                  setFormData({ ...formData, priority: e.target.value })
                }
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Status</label>
              <select
                value={formData.status}
                onChange={(e) =>
                  setFormData({ ...formData, status: e.target.value })
                }
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium mb-1 text-gray-700">Description</label>
              <textarea
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                rows="3"
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Category</label>
              <input
                type="text"
                value={formData.category}
                onChange={(e) =>
                  setFormData({ ...formData, category: e.target.value })
                }
                placeholder="e.g., Venue, Catering"
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">Assigned To</label>
              <input
                type="text"
                value={formData.assigned_to}
                onChange={(e) =>
                  setFormData({ ...formData, assigned_to: e.target.value })
                }
                placeholder="Name or email"
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">
                Estimated Cost
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.estimated_cost}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    estimated_cost: e.target.value,
                  })
                }
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">
                Actual Cost
              </label>
              <input
                type="number"
                step="0.01"
                value={formData.actual_cost}
                onChange={(e) =>
                  setFormData({ ...formData, actual_cost: e.target.value })
                }
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">
                Linked Event
              </label>
              <select
                value={formData.event_id}
                onChange={(e) =>
                  setFormData({ ...formData, event_id: e.target.value })
                }
                className="w-full px-3 py-2 border-2 border-gray-400 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-gray-900"
              >
                <option value="">None</option>
                {events?.map((event) => (
                  <option key={event.id} value={event.id}>
                    {event.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1 text-gray-700">
                Reminder Date & Time
              </label>
              <DateInput
                withTime
                value={formData.reminder_date}
                onChange={(value) => setFormData({ ...formData, reminder_date: value })}
                ariaLabel="Task reminder date and time"
              />
            </div>
          </div>
          <div className="flex justify-end mt-4 gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false)
                setEditingTaskId(null)
                setFormData({
                  title: '',
                  description: '',
                  priority: 'medium',
                  status: 'todo',
                  due_date: '',
                  category: '',
                  assigned_to: '',
                  estimated_cost: '',
                  actual_cost: '',
                })
              }}
              className="px-4 py-2 border-2 border-gray-400 text-gray-900 rounded-lg hover:bg-gray-100 font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
              disabled={createTask.isPending || editTask.isPending}
            >
              {editingTaskId ? 'Update Task' : 'Create Task'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="text-center py-12">
          <p className="text-gray-600">Loading tasks...</p>
        </div>
      ) : (tasks?.length || 0) === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No tasks yet"
          description="Build your planning checklist from scratch or import a curated template with due dates counted back from your wedding day."
          actions={[
            {
              label: 'Add Task',
              icon: PlusCircle,
              onClick: () => {
                resetForm()
                setShowForm(true)
              },
            },
            {
              label: 'Use Sample Template',
              icon: FileText,
              onClick: () => setShowTemplates(true),
              variant: 'secondary',
            },
          ]}
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-4 overflow-x-auto pb-4 min-h-[500px]">
            <KanbanColumn
              id="todo"
              title="To Do"
              tasks={tasksByStatus.todo}
              onEdit={handleEdit}
              onDelete={(id) => deleteTask.mutate(id)}
            />
            <KanbanColumn
              id="in_progress"
              title="In Progress"
              tasks={tasksByStatus.in_progress}
              onEdit={handleEdit}
              onDelete={(id) => deleteTask.mutate(id)}
            />
            <KanbanColumn
              id="completed"
              title="Completed"
              tasks={tasksByStatus.completed}
              onEdit={handleEdit}
              onDelete={(id) => deleteTask.mutate(id)}
            />
            <KanbanColumn
              id="cancelled"
              title="Cancelled"
              tasks={tasksByStatus.cancelled}
              onEdit={handleEdit}
              onDelete={(id) => deleteTask.mutate(id)}
            />
          </div>
          <DragOverlay>
            {activeId ? (() => {
              const task = tasks?.find(t => t.id === activeId)
              if (!task) return null
              return (
                <div className="bg-white rounded-lg shadow-lg border-2 border-blue-400 p-4 w-64 opacity-90 rotate-2">
                  <h3 className="font-semibold text-gray-900 text-sm mb-1">{task.title}</h3>
                  <span className="text-xs text-gray-600">{task.priority}</span>
                </div>
              )
            })() : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  )
}

export default TasksPage
