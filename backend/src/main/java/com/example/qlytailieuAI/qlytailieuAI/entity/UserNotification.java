package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "NguoiDung_ThongBao")
@IdClass(UserNotificationId.class)
public class UserNotification {

    @Id
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiDung", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_user_notifications_users"))
    User user;

    @Id
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaThongBao", referencedColumnName = "MaThongBao",
            foreignKey = @ForeignKey(name = "FK_user_notifications_notifications"))
    Notification notification;

    @Column(name = "DaDoc")
    Boolean isRead;

    @Column(name = "NgayDoc")
    LocalDateTime readAt;

}
