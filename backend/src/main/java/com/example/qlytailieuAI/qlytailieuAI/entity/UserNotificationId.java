package com.example.qlytailieuAI.qlytailieuAI.entity;

import java.io.Serializable;
import lombok.*;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode
public class UserNotificationId implements Serializable {
    User user;
    Notification notification;
}
