from django.urls import path

from chat import views

urlpatterns = [
    path("", views.home, name="home"),
    path("assistant", views.index, name="index"),
    path("api/chat", views.chat_api, name="chat_api"),
    path("api/lead", views.lead_api, name="lead_api"),
    path("api/health", views.health, name="health"),
]
