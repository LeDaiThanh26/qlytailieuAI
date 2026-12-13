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
@Table(name = "ThuMuc")
public class Folder {

    @Id
    @Column(name = "MaThuMuc")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiDung", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_folders_users"))
    User user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaThuMucCha", referencedColumnName = "MaThuMuc",
            foreignKey = @ForeignKey(name = "FK_folders_folders"))
    Folder parentFolder;

    @Column(name = "TenThuMuc", length = 150)
    String name;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

    @Column(name = "NgayCapNhat")
    LocalDateTime updatedAt;

}
