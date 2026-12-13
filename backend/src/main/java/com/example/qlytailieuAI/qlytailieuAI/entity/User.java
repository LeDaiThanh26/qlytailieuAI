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
@Table(name = "NguoiDung")
public class User {

    @Id
    @Column(name = "MaNguoiDung")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaVaiTro", referencedColumnName = "MaVaiTro",
            foreignKey = @ForeignKey(name = "FK_users_roles"))
    Role role;

    @Column(name = "HoTen", length = 100)
    String fullName;

    @Column(name = "Email", length = 100, unique = true, nullable = false)
    String email;

    @Column(name = "MatKhau", length = 255)
    String password;

    @Column(name = "TrangThai")
    String status;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;
}
